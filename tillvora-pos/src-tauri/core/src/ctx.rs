use crate::auth::{self, Kind, Session};
use crate::db::DataDirectories;
use crate::error::{AppError, AppResult};
use rusqlite::Connection;
use std::collections::HashMap;
use std::time::{Duration, Instant};

const APPROVAL_TTL: Duration = Duration::from_secs(180);

pub struct Approval {
    pub permission: String,
    pub approver: i64,
    pub requested_by: i64,
    pub at: Instant,
}
pub type Approvals = HashMap<String, Approval>;

/// Everything a command may touch. `me` comes from Rust memory, never from the request.
pub struct Ctx<'a> {
    pub conn: &'a mut Connection,
    pub dirs: &'a DataDirectories,
    pub me: Session,
    pub approvals: &'a mut Approvals,
}

impl Ctx<'_> {
    /// Ok(None): the user holds the permission. Ok(Some(id)): a manager approved it. A token works once.
    pub fn authorise(&mut self, perm: &str, tokens: &[String]) -> AppResult<Option<i64>> {
        if self.me.can(perm) {
            return Ok(None);
        }
        for t in tokens {
            let ok = self.approvals.get(t).is_some_and(|a| a.permission == perm && a.requested_by == self.me.user_id && a.at.elapsed() < APPROVAL_TTL);
            if ok {
                return Ok(self.approvals.remove(t).map(|a| a.approver));
            }
        }
        Err(AppError::NeedsApproval(perm.into()))
    }

    /// A manager signs with their own credential for one named permission.
    pub fn grant(&mut self, username: &str, secret: &str, kind: Kind, perm: &str) -> AppResult<String> {
        const ALLOWED: [&str; 7] = ["pos.price_override", "pos.discount.line", "pos.discount.invoice", "pos.void_or_revise", "pos.return", "pos.credit_override", "pos.restricted_sale"];
        if !ALLOWED.contains(&perm) && perm != "pos.credit_sale" {
            return Err(AppError::Forbidden("This action cannot be approved for another user".into()));
        }
        let id = auth::verify_user(self.conn, username, secret, kind, "MANAGER_OVERRIDE")?;
        let s = auth::load_session(self.conn, id)?.ok_or_else(|| AppError::Auth("Account is disabled".into()))?;
        if s.business_id != self.me.business_id || !s.can(perm) {
            return Err(AppError::Forbidden("That user cannot approve this action".into()));
        }
        self.approvals.retain(|_, a| a.at.elapsed() < APPROVAL_TTL);
        let token = uuid::Uuid::new_v4().to_string();
        self.approvals.insert(token.clone(), Approval { permission: perm.into(), approver: id, requested_by: self.me.user_id, at: Instant::now() });
        Ok(token)
    }

    pub fn reauth(&self, password: &str) -> AppResult<()> {
        auth::verify_user(self.conn, &self.me.username, password, Kind::Password, "LOGIN_PASSWORD").map(|_| ())
    }
}
