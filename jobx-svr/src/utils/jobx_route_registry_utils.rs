//! # jobx 路由清单上报
//!
//! 启动时把 `#[router]` 宏同源生成的 `(method, 服务内路径模板)` 清单上报给 adm，
//! 由 adm 对账 `adm_perm`、生成网关快照。服务内不做任何权限判断。
//!
//! 上报失败不影响服务启动：重试若干次后放弃，只留告警。权限点由 adm 管理，
//! 网关在快照里看不到新路由时按「未接管」处理，不会因为上报失败而放行受控接口。

use crate::config::RouteRegistryConfig;
use serde::Serialize;
use std::time::Duration;
use tracing::{info, warn};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RouteTemplate<'a> {
    method: &'a str,
    template: &'a str,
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
        let routes = robotech::web::collect_route_templates();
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

fn build_report<'a>(svc_code: &'a str, routes: &[(&'static str, &'static str)]) -> RouteReport<'a> {
    RouteReport {
        svc_code,
        version_hash: version_hash(routes),
        routes: routes
            .iter()
            .map(|(method, template)| RouteTemplate { method, template })
            .collect(),
    }
}

/// 稳定版本摘要：排序后对 `METHOD:模板` 做 FNV-1a。
///
/// 只用于判断清单是否变化，不做安全用途，因此不引入额外哈希依赖。
pub fn version_hash(routes: &[(&str, &str)]) -> String {
    let mut sorted = routes.to_vec();
    sorted.sort_unstable();
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for (method, template) in sorted {
        for byte in method
            .bytes()
            .chain(b":".iter().copied())
            .chain(template.bytes())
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
        let routes = robotech::web::collect_route_templates();
        let payload = build_report("jobx-svr", &routes);
        assert_eq!(payload.routes.len(), 75);
        assert_eq!(payload.svc_code, "jobx-svr");
        assert_eq!(payload.version_hash.len(), 16);
    }

    #[test]
    fn version_hash_is_order_independent() {
        let a = [("GET", "/a"), ("POST", "/b")];
        let b = [("POST", "/b"), ("GET", "/a")];
        assert_eq!(version_hash(&a), version_hash(&b));
        assert_ne!(version_hash(&a), version_hash(&[("GET", "/a")]));
    }
}
