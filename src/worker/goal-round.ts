/** goals g 의 지금 목표 회차. 목표는 1번만 고칠 수 있다. */
export const CURRENT_GOAL_ROUND = "CASE WHEN g.edited_at IS NULL THEN 0 ELSE 1 END";
