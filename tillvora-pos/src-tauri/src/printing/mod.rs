use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrinterDevice {
    pub name: String,
    pub is_default: bool,
    pub driver_source: String,
}

/// Enumerates installed OS printers via Windows Print Spooler (or safe empty list on non-Windows dev hosts).
pub fn list_installed_printers() -> AppResult<Vec<PrinterDevice>> {
    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        let output = Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "Get-Printer | Select-Object Name, Default | ConvertTo-Json -Compress",
            ])
            .output()
            .map_err(|e| AppError::Printing(format!("Failed to query Windows printers: {e}")))?;

        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if stdout.is_empty() {
            return Ok(vec![]);
        }

        let val: serde_json::Value = serde_json::from_str(&stdout).unwrap_or(serde_json::json!([]));
        let arr = if val.is_array() {
            val.as_array().cloned().unwrap_or_default()
        } else {
            vec![val]
        };

        let printers = arr
            .into_iter()
            .filter_map(|item| {
                let name = item.get("Name")?.as_str()?.to_string();
                let is_default = item.get("Default").and_then(|v| v.as_bool()).unwrap_or(false);
                Some(PrinterDevice {
                    name,
                    is_default,
                    driver_source: "Windows Print Spooler".to_string(),
                })
            })
            .collect();
        Ok(printers)
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(vec![PrinterDevice {
            name: "System Print Dialog (Non-Windows Host)".to_string(),
            is_default: true,
            driver_source: "OS Print Preview".to_string(),
        }])
    }
}
