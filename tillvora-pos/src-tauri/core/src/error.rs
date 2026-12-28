use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Invalid data: {0}")]
    Json(#[from] serde_json::Error),
    #[error("{0}")]
    Auth(String),
    #[error("Permission denied: {0}")]
    Forbidden(String),
    #[error("{0}")]
    Validation(String),
    #[error("{0}")]
    BusinessRule(String),
    /// Raised when a manager's approval would allow the action. Carries the permission code.
    #[error("Approval required: {0}")]
    NeedsApproval(String),
    #[error("Backup error: {0}")]
    Backup(String),
    #[error("Printing error: {0}")]
    Printing(String),
    #[error("Licence error: {0}")]
    License(String),
}

impl AppError {
    pub fn code(&self) -> &'static str {
        match self {
            AppError::Database(_) => "DATABASE",
            AppError::Io(_) => "IO",
            AppError::Json(_) => "INVALID_REQUEST",
            AppError::Auth(_) => "AUTH",
            AppError::Forbidden(_) => "FORBIDDEN",
            AppError::Validation(_) => "VALIDATION",
            AppError::BusinessRule(_) => "BUSINESS_RULE",
            AppError::NeedsApproval(_) => "NEEDS_APPROVAL",
            AppError::Backup(_) => "BACKUP",
            AppError::Printing(_) => "PRINTING",
            AppError::License(_) => "LICENSE",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut s = serializer.serialize_struct("AppError", 3)?;
        s.serialize_field("code", self.code())?;
        s.serialize_field("message", &self.to_string())?;
        s.serialize_field("permission", &if let AppError::NeedsApproval(p) = self { Some(p) } else { None })?;
        s.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;

pub fn invalid<T>(msg: impl Into<String>) -> AppResult<T> {
    Err(AppError::Validation(msg.into()))
}
pub fn rule<T>(msg: impl Into<String>) -> AppResult<T> {
    Err(AppError::BusinessRule(msg.into()))
}
