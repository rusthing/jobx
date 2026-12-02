//! 服务路由上报配置。
//!
//! 这是 adm 路由注册/对账的客户端开关：启动时把宏生成的路由清单 POST 给 adm。
//! 默认关闭，避免本地开发或未接入 adm 的环境产生无意义的重试。

use serde::Deserialize;

fn default_svc_code() -> String {
    "jobx-svr".to_string()
}

fn default_timeout_ms() -> u64 {
    3_000
}

fn default_retry_interval_ms() -> u64 {
    5_000
}

fn default_max_attempts() -> u32 {
    20
}

/// # 路由上报配置
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub struct RouteRegistryConfig {
    /// 是否启用启动上报
    #[serde(default)]
    pub enabled: bool,
    /// adm 上报接口，例如 `http://adm-rs-svr:9007/adm/route-registry/report`
    #[serde(default)]
    pub adm_url: String,
    /// 服务编码，写入 `adm_route_registry.svc_code`
    #[serde(default = "default_svc_code")]
    pub svc_code: String,
    /// 单次请求超时（毫秒）
    #[serde(default = "default_timeout_ms")]
    pub timeout_ms: u64,
    /// 重试间隔（毫秒）
    #[serde(default = "default_retry_interval_ms")]
    pub retry_interval_ms: u64,
    /// 最大尝试次数（adm 未就绪时多试几次）
    #[serde(default = "default_max_attempts")]
    pub max_attempts: u32,
}

impl Default for RouteRegistryConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            adm_url: String::new(),
            svc_code: default_svc_code(),
            timeout_ms: default_timeout_ms(),
            retry_interval_ms: default_retry_interval_ms(),
            max_attempts: default_max_attempts(),
        }
    }
}
