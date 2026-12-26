use crate::dic::{JobType, TaskStatus, TaskType};
use robotech::api::Duration;
use robotech::macros::crud_dto;

#[crud_dto]
pub struct JobxTaskDto {
    /// 任务类型: 1=立即执行, 2=计划执行
    pub task_type: TaskType,
    /// 任务计划ID
    pub job_id: Option<u64>,
    /// 任务状态: 0=运行中, 1=成功, 2=失败, 3=跳过
    #[db_default]
    pub status: TaskStatus,
    /// 分派时间戳
    pub assign_ms: u64,
    /// 预定开始执行时间戳
    pub scheduled_exec_start_ms: Option<u64>,
    /// 执行器编码
    /// @len 1..=50
    /// @values
    pub executor_code: String,
    /// 执行器实例
    /// @len 0..=100
    pub executor_instance: Option<String>,
    /// 执行参数
    /// @len 0..=800
    pub exec_params: Option<String>,
    /// 计划类型: 0=手动分派, 1=cron表达式, 2=固定延迟, 3=固定频率
    pub job_type: JobType,
    /// 是否高频任务
    /// 库默认 false，新增不传时由数据库补默认值
    #[db_default]
    pub high_freq: Option<bool>,
    /// cron表达式
    /// @len 0..=30
    pub cron: Option<String>,
    /// 固定间隔时间
    pub interval_duration: Option<Duration>,
    /// 有效开始时间戳
    pub valid_begin_ms: Option<u64>,
    /// 有效结束时间戳
    pub valid_end_ms: Option<u64>,
    /// 执行截止时间戳
    /// 高频任务本次分派的执行时段终点，由服务端在 take 时算出：
    /// `min(valid_end_ms, scheduled_exec_start_ms + high_freq_assign_interval)`。
    /// 为空表示不限（非高频任务、或历史数据）。
    pub exec_deadline_ms: Option<u64>,
    /// 分派提前毫秒数
    pub assign_lead_ms: Option<u32>,
    /// 执行详情
    /// @len 0..=800
    pub exec_detail: Option<String>,
    /// 开始执行时间戳
    pub exec_start_ms: Option<u64>,
    /// 结束执行时间戳
    pub exec_end_ms: Option<u64>,
}
