use anyhow::anyhow;
use config::Value;
use jobx_svr::config::AppConfig;
use jobx_svr::utils::{
    setup_jobx_scheduler, setup_jobx_task_cleaner, setup_jobx_task_reaper,
    validate_route_policy_on_startup,
};
use robotech::app::setup_id_worker;
use robotech::db::setup_db_conn;
use robotech::macros::{bootstrap, db_migrate, log_call};
use robotech::redis::setup_redis_conn;
use robotech::web::setup_web_server;
use std::collections::HashMap;
use std::sync::Arc;

bootstrap!(AppConfig);

/// # 初始化或更新应用配置
#[log_call]
async fn setup(
    app_config: &Arc<AppConfig>,
    changed: &Option<HashMap<String, Value>>,
    port: Option<u16>,
    old_pid: Option<u32>,
) -> Result<(), anyhow::Error> {
    // 运行环境先校验再碰数据库：profile 拼错会让「是否免登录」走向不可预期的分支，
    // 必须在监听端口前让进程起不来。
    jobx_svr::config::validate_app_config(app_config.as_ref()).map_err(|error| anyhow!(error))?;
    jobx_svr::config::set_app_profile(app_config.profile.as_deref());

    let db_url = app_config.db.get_url();
    db_migrate!(db_url);

    setup_id_worker(app_config.id_worker.clone(), changed).await?;
    setup_redis_conn(app_config.redis.clone(), changed).await?;
    setup_db_conn(app_config.db.clone(), changed).await?;

    setup_jobx_scheduler(app_config.jobx_scheduler.clone(), changed);
    setup_jobx_task_reaper(app_config.jobx_task_reaper.clone(), changed);
    setup_jobx_task_cleaner(app_config.jobx_task_cleaner.clone(), changed);
    setup_web_server(app_config.web.clone(), port, old_pid, changed).await?;

    // 声明文件与真实路由表比对，问题只记日志；访问策略由 adm 导入后进入快照。
    validate_route_policy_on_startup();

    Ok(())
}
