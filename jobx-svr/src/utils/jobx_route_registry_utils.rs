//! # jobx 路由清单上报
//!
//! 启动时把 `#[router]` 宏同源生成的路由元数据（方法、模板、名称、主体、操作类型）
//! 上报给 adm，由 adm 直接创建完整权限点并生成网关快照。服务内不做任何权限判断。
//!
//! 上报失败不影响服务启动：重试若干次后放弃，只留告警。权限点由 adm 管理，
//! 网关在快照里看不到新路由时按「未接管」处理，不会因为上报失败而放行受控接口。

use crate::config::RouteRegistryConfig;
use robotech::web::RouteTemplateMeta;
use serde::Serialize;
use std::time::Duration;
use tracing::{info, warn};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RouteTemplate<'a> {
    method: &'a str,
    template: &'a str,
    name: &'a str,
    subject: &'a str,
    op_type: &'a str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RouteReport<'a> {
    svc_code: &'a str,
    version_hash: String,
    routes: Vec<RouteTemplate<'a>>,
}

/// # 启动上报（不阻塞启动）
///
/// `enabled = false` 或 `adm-url` 为空时直接跳过：本地开发不需要 adm。
pub fn setup_route_registry(config: &RouteRegistryConfig) {
    if !config.enabled || config.adm_url.trim().is_empty() {
        return;
    }
    let config = config.clone();
    tokio::spawn(async move {
        let routes = robotech::web::collect_route_metas();
        if routes.is_empty() {
            warn!("路由清单为空，跳过 adm 上报");
            return;
        }
        let payload = build_report(&config.svc_code, &routes);
        info!(
            svc = %config.svc_code,
            routes = routes.len(),
            version = %payload.version_hash,
            "开始上报路由清单到 adm"
        );
        for attempt in 1..=config.max_attempts.max(1) {
            match report_once(&config, &payload).await {
                Ok(()) => {
                    info!(
                        svc = %config.svc_code,
                        routes = routes.len(),
                        "路由清单上报成功"
                    );
                    return;
                }
                Err(error) => {
                    warn!(
                        attempt,
                        max = config.max_attempts,
                        url = %config.adm_url,
                        %error,
                        "路由清单上报失败"
                    );
                    tokio::time::sleep(Duration::from_millis(config.retry_interval_ms.max(500)))
                        .await;
                }
            }
        }
    });
}

fn build_report<'a>(svc_code: &'a str, routes: &[RouteTemplateMeta]) -> RouteReport<'a> {
    RouteReport {
        svc_code,
        version_hash: version_hash(routes),
        routes: routes
            .iter()
            .map(|meta| RouteTemplate {
                method: meta.method,
                template: meta.template,
                name: meta.name,
                subject: meta.subject,
                op_type: meta.op_type,
            })
            .collect(),
    }
}

/// 稳定版本摘要：按 `METHOD:模板` 排序后，对整条元数据做 FNV-1a。
///
/// 只用于判断清单是否变化，不做安全用途，因此不引入额外哈希依赖。
pub fn version_hash(routes: &[RouteTemplateMeta]) -> String {
    let mut sorted: Vec<&RouteTemplateMeta> = routes.iter().collect();
    sorted.sort_unstable_by_key(|meta| (meta.method, meta.template));
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for meta in sorted {
        for byte in meta
            .method
            .bytes()
            .chain(b":".iter().copied())
            .chain(meta.template.bytes())
            .chain(b"\n".iter().copied())
            .chain(meta.name.bytes())
            .chain(b"\n".iter().copied())
            .chain(meta.subject.bytes())
            .chain(b"\n".iter().copied())
            .chain(meta.op_type.bytes())
            .chain(b"\n".iter().copied())
        {
            hash ^= u64::from(byte);
            hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
        }
    }
    format!("{hash:016x}")
}

async fn report_once(
    config: &RouteRegistryConfig,
    payload: &RouteReport<'_>,
) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(config.timeout_ms.max(500)))
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .post(config.adm_url.trim())
        .json(payload)
        .send()
        .await
        .map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!("adm 返回 HTTP {}", response.status()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn report_covers_all_jobx_routes() {
        let routes = robotech::web::collect_route_metas();
        let payload = build_report("jobx-svr", &routes);
        assert_eq!(payload.routes.len(), 75);
        assert_eq!(payload.svc_code, "jobx-svr");
        assert_eq!(payload.version_hash.len(), 16);
        assert!(
            payload
                .routes
                .iter()
                .all(|route| !route.name.is_empty()
                    && !route.subject.is_empty()
                    && !route.op_type.is_empty()),
            "每条路由都必须由宏生成名称/主体/操作类型"
        );
    }

    fn meta(method: &'static str, template: &'static str) -> RouteTemplateMeta {
        RouteTemplateMeta {
            method,
            template,
            name: "测试-查询",
            subject: "测试",
            op_type: "query",
        }
    }

    #[test]
    fn version_hash_is_order_independent() {
        let a = [meta("GET", "/a"), meta("POST", "/b")];
        let b = [meta("POST", "/b"), meta("GET", "/a")];
        assert_eq!(version_hash(&a), version_hash(&b));
        assert_ne!(version_hash(&a), version_hash(&[meta("GET", "/a")]));
    }
}
