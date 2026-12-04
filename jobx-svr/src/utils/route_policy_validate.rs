//! # 启动期校验路由访问策略声明
//!
//! 声明文件是访问策略、分组归属与免授权白名单的唯一来源。服务启动时把它与
//! 编译期真实注册的路由表比对，发现漏声明/多声明立即留下 error 日志；
//! 相同逻辑在 `#[test]` 里也跑一遍，CI 会把它当失败处理。
//!
//! 不在启动时阻断进程：声明问题由 adm 导入与网关共同兜底（未声明的路由
//! 不会进入快照，网关按 `deny` 处理），但必须让问题在日志里一眼可见。

use robotech::web::route_policy::parse_and_validate;
use tracing::{error, info};

/// 与服务源码同仓的声明文件；导入与校验都读这一份。
pub const POLICY_YAML: &str = include_str!("../../config/route-policies/jobx-svr.yaml");

/// 启动时校验（不阻塞启动）
pub fn validate_route_policy_on_startup() {
    let specs = robotech::web::collect_route_specs();
    let (file, validation) = match parse_and_validate(POLICY_YAML, &specs) {
        Ok(parsed) => parsed,
        Err(error) => {
            error!(%error, "路由访问策略声明解析失败");
            return;
        }
    };

    for item in &validation.errors {
        error!(service = %file.service, %item, "路由访问策略声明错误");
    }
    for key in &validation.code_only {
        error!(
            service = %file.service,
            method = %key.method,
            path = %key.path,
            "代码已注册但声明文件未覆盖；该路由将被按 deny 处理"
        );
    }
    for key in &validation.file_only {
        error!(
            service = %file.service,
            method = %key.method,
            path = %key.path,
            "声明文件中的路由在代码里不存在"
        );
    }
    for conflict in &validation.conflicts {
        tracing::warn!(service = %file.service, %conflict, "白名单与路由策略冲突");
    }

    if validation.importable() && validation.code_only.is_empty() && validation.conflicts.is_empty() {
        info!(
            service = %file.service,
            routes = file.routes.len(),
            whitelist = file.authn_whitelist.len(),
            "路由访问策略声明校验通过"
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 声明文件完整覆盖_75_条路由且无冲突() {
        let specs = robotech::web::collect_route_specs();
        let (file, validation) = parse_and_validate(POLICY_YAML, &specs).expect("声明文件应可解析");
        assert_eq!(file.service, "jobx-svr");
        assert_eq!(file.routes.len(), 75, "每条路由都必须显式声明");
        assert!(
            validation.errors.is_empty(),
            "声明错误: {:?}",
            validation.errors
        );
        assert!(
            validation.code_only.is_empty(),
            "有路由没声明: {:?}",
            validation.code_only
        );
        assert!(
            validation.file_only.is_empty(),
            "声明了不存在的路由: {:?}",
            validation.file_only
        );
        assert!(validation.importable());
    }

    #[test]
    fn 分组全部落在_adm_目录内() {
        let specs = robotech::web::collect_route_specs();
        let (file, _) = parse_and_validate(POLICY_YAML, &specs).expect("声明文件应可解析");
        // 与 adm `perm_group_catalog.rs` 的三条外部服务分组一一对应；
        // jobx 不允许声明目录外的分组，否则 adm 导入会整份拒绝。
        const ALLOWED: &[&str] = &[
            "平台管理/外部服务路由/任务计划",
            "平台管理/外部服务路由/任务记录",
            "平台管理/外部服务路由/任务分组",
        ];
        for route in &file.routes {
            let group = route.group.as_deref().unwrap_or("");
            assert!(
                ALLOWED.contains(&group),
                "{} {} 的分组 `{group}` 不在 adm 分组目录内",
                route.method,
                route.path
            );
        }
        let used: std::collections::BTreeSet<&str> =
            file.routes.iter().filter_map(|r| r.group.as_deref()).collect();
        assert_eq!(used.len(), 3, "75 条路由应分布到 3 个业务分组，而不是一条一个组");
    }

    #[test]
    fn 白名单只收精确_url_且降级必须有告警() {
        let specs = robotech::web::collect_route_specs();
        let (file, validation) = parse_and_validate(POLICY_YAML, &specs).expect("声明文件应可解析");
        assert!(!file.authn_whitelist.is_empty());
        assert!(
            file.authn_whitelist
                .iter()
                .all(|rule| !rule.reason.trim().is_empty()),
            "免授权条目必须写理由"
        );
        assert!(
            file.authn_whitelist
                .iter()
                .all(|rule| !rule.path.contains('{') && !rule.path.contains('*')),
            "白名单只允许无参数的精确 URL"
        );
        assert!(
            !validation.conflicts.is_empty(),
            "白名单把 authz 路由放进免授权时必须产生降级告警"
        );
        assert!(
            validation
                .conflicts
                .iter()
                .all(|conflict| conflict.contains("降级告警")),
            "冲突只应是 authz 降级，不应出现 deny/api: {:?}",
            validation.conflicts
        );
    }
}
