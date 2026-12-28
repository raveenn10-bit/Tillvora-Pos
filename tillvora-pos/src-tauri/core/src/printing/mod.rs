//! Printer discovery and raw printing. Receipts arrive as a 1-bit image, so Sinhala prints on any ESC/POS printer.
use crate::error::{invalid, AppResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
pub struct PrinterDevice {
    pub name: String,
    pub is_default: bool,
}

#[derive(Deserialize)]
pub struct Raster {
    pub printer: String,
    /// ESCPOS for receipts, TSPL for label printers
    pub language: String,
    /// Pixels; 8 dots per mm at 203 dpi
    pub width: usize,
    pub height: usize,
    /// Row-major bits, most significant first, 1 = black, base64
    pub bits: String,
    #[serde(default)]
    pub copies: usize,
    #[serde(default)]
    pub open_drawer: bool,
    pub label_mm: Option<(u32, u32, u32)>,
}

pub fn encode(r: &Raster) -> AppResult<Vec<u8>> {
    use base64::Engine;
    let stride = r.width.div_ceil(8);
    let bits = base64::engine::general_purpose::STANDARD.decode(&r.bits).unwrap_or_default();
    if r.width == 0 || r.height == 0 || r.width > 1200 || r.height > 20_000 || bits.len() != stride * r.height {
        return invalid("The print image is not valid");
    }
    let copies = r.copies.clamp(1, 200);
    let mut o = Vec::with_capacity(bits.len() + 256);
    if r.language == "TSPL" {
        let (w, h, gap) = r.label_mm.unwrap_or((r.width as u32 / 8, r.height as u32 / 8, 2));
        o.extend(format!("SIZE {w} mm,{h} mm\r\nGAP {gap} mm,0 mm\r\nDIRECTION 1\r\nCLS\r\nBITMAP 0,0,{stride},{},0,", r.height).bytes());
        o.extend(bits.iter().map(|b| !b)); // TSPL prints zeros
        o.extend(format!("\r\nPRINT {copies},1\r\n").bytes());
        return Ok(o);
    }
    for _ in 0..copies {
        o.extend([0x1B, b'@']);
        for band in bits.chunks(stride * 256) {
            let h = band.len() / stride;
            o.extend([0x1D, b'v', b'0', 0, stride as u8, (stride >> 8) as u8, h as u8, (h >> 8) as u8]);
            o.extend(band);
        }
        o.extend([0x1B, b'd', 4, 0x1D, b'V', 66, 0]); // feed and partial cut
    }
    if r.open_drawer {
        o.extend([0x1B, b'p', 0, 25, 250]);
    }
    Ok(o)
}

#[cfg(windows)]
mod os {
    use super::*;
    use crate::error::AppError;
    use windows::core::{HSTRING, PCWSTR, PWSTR};
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Graphics::Printing::*;

    pub fn list() -> AppResult<Vec<PrinterDevice>> {
        unsafe {
            let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
            let (mut need, mut n) = (0u32, 0u32);
            let _ = EnumPrintersW(flags, PCWSTR::null(), 4, None, &mut need, &mut n);
            if need == 0 {
                return Ok(vec![]);
            }
            let mut buf = vec![0u64; (need as usize).div_ceil(8)]; // u64 keeps the structures aligned
            let bytes = std::slice::from_raw_parts_mut(buf.as_mut_ptr() as *mut u8, need as usize);
            EnumPrintersW(flags, PCWSTR::null(), 4, Some(bytes), &mut need, &mut n).map_err(|e| AppError::Printing(e.to_string()))?;
            let mut size = 0u32;
            let _ = GetDefaultPrinterW(PWSTR::null(), &mut size);
            let mut d = vec![0u16; size as usize + 1];
            let def = if GetDefaultPrinterW(PWSTR(d.as_mut_ptr()), &mut size).as_bool() { PWSTR(d.as_mut_ptr()).to_string().unwrap_or_default() } else { String::new() };
            Ok(std::slice::from_raw_parts(buf.as_ptr() as *const PRINTER_INFO_4W, n as usize)
                .iter()
                .filter_map(|p| p.pPrinterName.to_string().ok())
                .map(|name| PrinterDevice { is_default: name == def, name })
                .collect())
        }
    }

    pub fn raw(printer: &str, data: &[u8]) -> AppResult<()> {
        let e = |e: windows::core::Error| AppError::Printing(e.to_string());
        unsafe {
            let mut h = HANDLE::default();
            OpenPrinterW(&HSTRING::from(printer), &mut h, None).map_err(e)?;
            let (mut name, mut ty) = (wide("TILLVORA POS"), wide("RAW"));
            let doc = DOC_INFO_1W { pDocName: PWSTR(name.as_mut_ptr()), pOutputFile: PWSTR::null(), pDatatype: PWSTR(ty.as_mut_ptr()) };
            let mut res = Err(AppError::Printing("Windows did not accept the print job".into()));
            if StartDocPrinterW(h, 1, &doc) != 0 {
                let mut written = 0u32;
                let _ = StartPagePrinter(h);
                let ok = WritePrinter(h, data.as_ptr() as *const _, data.len() as u32, &mut written).as_bool() && written as usize == data.len();
                let _ = EndPagePrinter(h);
                let _ = EndDocPrinter(h);
                if ok {
                    res = Ok(());
                }
            }
            let _ = ClosePrinter(h);
            res
        }
    }
    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain([0]).collect()
    }
}

#[cfg(not(windows))]
mod os {
    use super::*;
    use crate::error::AppError;
    /// Development hosts have no Windows spooler, so no printer is reported and nothing claims to print.
    pub fn list() -> AppResult<Vec<PrinterDevice>> {
        Ok(vec![])
    }
    pub fn raw(_: &str, _: &[u8]) -> AppResult<()> {
        Err(AppError::Printing("Direct printing needs Windows".into()))
    }
}

pub fn list_installed_printers() -> AppResult<Vec<PrinterDevice>> {
    os::list()
}

pub fn print(r: &Raster) -> AppResult<()> {
    os::raw(&r.printer, &encode(r)?)
}
