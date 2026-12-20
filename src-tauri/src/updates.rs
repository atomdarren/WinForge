use std::path::PathBuf;

use futures_util::StreamExt;
use regex::Regex;
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;

use crate::models::{
    CatalogUpdate, UpdateDownloadProgress, UpdateDownloadResult, UpdateScanResult,
};
use crate::wim::detect_os_release_label;

const CATALOG_USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) WinForge/0.2";

fn html_unescape(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
}

fn strip_tags(s: &str) -> String {
    let re = Regex::new(r"<[^>]+>").unwrap();
    let cleaned = re.replace_all(s, " ");
    let ws = Regex::new(r"\s+").unwrap();
    ws.replace_all(&html_unescape(&cleaned), " ").trim().to_string()
}

/// Parses Microsoft Update Catalog `Search.aspx` HTML table rows into structured `CatalogUpdate` items.
pub fn parse_catalog_search_html(html: &str) -> Vec<CatalogUpdate> {
    let row_re = Regex::new(r#"(?is)<tr[^>]*id="([0-9a-fA-F-]{36})_R\d+"[^>]*>(.*?)</tr>"#).unwrap();
    let td_re = Regex::new(r"(?is)<td[^>]*>(.*?)</td>").unwrap();
    let kb_re = Regex::new(r"(?i)\b(KB\d{6,8})\b").unwrap();

    let mut updates = Vec::new();
    for caps in row_re.captures_iter(html) {
        let update_id = caps[1].to_string();
        let row_body = &caps[2];

        let cols: Vec<String> = td_re
            .captures_iter(row_body)
            .map(|c| strip_tags(&c[1]))
            .collect();

        // Standard Microsoft Update Catalog columns:
        // [0] checkbox/icon, [1] Title, [2] Products, [3] Classification, [4] Last Updated, [5] Version, [6] Size
        if cols.len() < 7 {
            continue;
        }
        let title = cols[1].clone();
        if title.is_empty() {
            continue;
        }

        let kb_number = kb_re
            .captures(&title)
            .map(|c| c[1].to_ascii_uppercase())
            .unwrap_or_default();

        let lower_title = title.to_ascii_lowercase();
        let is_preview = lower_title.contains("preview");
        let is_cumulative_os = lower_title.contains("cumulative update for windows")
            && !lower_title.contains(".net framework")
            && !lower_title.contains("dynamic cumulative")
            && !lower_title.contains("safe os");

        // Clean Microsoft Catalog size cell (often formatted like "5112.3 MB 5360685387")
        let size_re = Regex::new(r"(?i)^\s*([\d.,]+\s*(?:KB|MB|GB|TB|B))").unwrap();
        let size_display = size_re
            .captures(&cols[6])
            .map(|c| c[1].to_string())
            .unwrap_or_else(|| cols[6].clone());

        updates.push(CatalogUpdate {
            catalog_url: format!(
                "https://www.catalog.update.microsoft.com/ScopedViewInline.aspx?updateid={}",
                update_id
            ),
            update_id,
            kb_number,
            title,
            products: cols[2].clone(),
            classification: cols[3].clone(),
            last_updated: cols[4].clone(),
            size_display,
            is_cumulative_os,
            is_preview,
        });
    }

    // Prioritize official Patch Tuesday Monthly OS Cumulative Updates (non-preview) first, newest first.
    updates.sort_by(|a, b| {
        let rank = |u: &CatalogUpdate| -> u8 {
            if u.is_cumulative_os && !u.is_preview {
                0
            } else if u.is_cumulative_os {
                1
            } else {
                2
            }
        };
        rank(a)
            .cmp(&rank(b))
            .then_with(|| b.title.cmp(&a.title))
    });

    updates
}

/// Extracts all direct `.msu` / `.cab` download URLs from Microsoft Update Catalog `DownloadDialog.aspx`.
/// Windows 11 24H2+ checkpoint cumulative updates often include 2 `.msu` files (checkpoint + latest LCU),
/// which are returned in installation order.
pub fn parse_download_dialog_urls(html: &str) -> Vec<String> {
    let url_re = Regex::new(r#"https?://[^'"\s<>\\]+\.(?:msu|cab)"#).unwrap();
    let mut urls = Vec::new();
    for m in url_re.find_iter(html) {
        let u = m.as_str().to_string();
        if !urls.contains(&u) {
            urls.push(u);
        }
    }
    urls
}

/// Scans the Microsoft Update Catalog for the latest Monthly Cumulative Updates matching the inspected ISO.
pub async fn scan_monthly_updates(
    os_version: &str,
    arch: &str,
    edition_name: &str,
    include_preview: bool,
) -> Result<UpdateScanResult, String> {
    let detected_os_label = detect_os_release_label(os_version, edition_name);
    let arch_term = match arch.to_ascii_lowercase().as_str() {
        "arm64" | "aarch64" => "arm64-based Systems",
        "x86" => "x86-based Systems",
        _ => "x64-based Systems",
    };

    // Microsoft Update Catalog titles use "Windows 11, version 26H2 for x64-based Systems" (with comma)
    // and older releases use "Windows 10 Version 22H2 for x64-based Systems".
    // Dropping punctuation around "Version" ensures Catalog search matches both styles reliably.
    let catalog_os_term = detected_os_label.replace(" Version ", " ");
    let search_query = format!("Cumulative Update {} {}", catalog_os_term, arch_term);

    let client = reqwest::Client::builder()
        .user_agent(CATALOG_USER_AGENT)
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .map_err(|e| format!("Failed creating HTTP client: {}", e))?;

    let resp = client
        .get("https://www.catalog.update.microsoft.com/Search.aspx")
        .query(&[("q", search_query.as_str())])
        .send()
        .await
        .map_err(|e| format!("Could not reach Microsoft Update Catalog: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Microsoft Update Catalog returned HTTP {}",
            resp.status()
        ));
    }

    let html = resp
        .text()
        .await
        .map_err(|e| format!("Failed reading catalog response: {}", e))?;

    let mut updates = parse_catalog_search_html(&html);
    if !include_preview {
        updates.retain(|u| !u.is_preview);
    }
    updates.truncate(15);

    Ok(UpdateScanResult {
        detected_os_label,
        detected_version: os_version.to_string(),
        detected_arch: arch.to_string(),
        search_query,
        updates,
    })
}

/// Resolves direct `.msu` / `.cab` download links for an Update Catalog GUID and downloads all
/// package files (including Win11 24H2+ checkpoint prerequisites) to `dest_dir`.
pub async fn download_catalog_update(
    app: AppHandle,
    update_id: String,
    dest_dir: String,
) -> Result<UpdateDownloadResult, String> {
    let _ = app.emit(
        "update://progress",
        UpdateDownloadProgress {
            update_id: update_id.clone(),
            file_name: "Resolving Microsoft download links...".into(),
            file_index: 0,
            total_files: 0,
            downloaded_bytes: 0,
            total_bytes: 0,
            percent: 0,
            status: "resolving".into(),
        },
    );

    let client = reqwest::Client::builder()
        .user_agent(CATALOG_USER_AGENT)
        .timeout(std::time::Duration::from_secs(1800))
        .build()
        .map_err(|e| format!("Failed creating HTTP client: {}", e))?;

    let payload = format!(
        r#"[{{"size":0,"languages":"","uidInfo":"{id}","updateID":"{id}"}}]"#,
        id = update_id
    );

    let dialog_resp = client
        .post("https://www.catalog.update.microsoft.com/DownloadDialog.aspx")
        .form(&[("updateIDs", payload.as_str())])
        .send()
        .await
        .map_err(|e| format!("Failed contacting DownloadDialog.aspx: {}", e))?;

    let dialog_html = dialog_resp
        .text()
        .await
        .map_err(|e| format!("Failed reading DownloadDialog response: {}", e))?;

    let urls = parse_download_dialog_urls(&dialog_html);
    if urls.is_empty() {
        return Err(
            "No direct .msu or .cab download links were found for this update in Microsoft Update Catalog."
                .into(),
        );
    }

    // Put this update's files in a dedicated clean subfolder per Microsoft's checkpoint MSU guidance:
    // "Copy the .msu files of the latest cumulative update (the target) and all prior checkpoint
    // cumulative updates to a local folder. Ensure that there are no other .msu files present.
    // Run DISM /Add-Package with the latest .msu file as the sole target."
    let kb_re = Regex::new(r"(?i)(kb\d{6,8})").unwrap();
    let folder_tag = urls
        .iter()
        .rev()
        .find_map(|u| {
            let lower = u.to_ascii_lowercase();
            if lower.contains("kb5043080") && urls.len() > 1 {
                None
            } else {
                kb_re.captures(u).map(|c| c[1].to_ascii_uppercase())
            }
        })
        .unwrap_or_else(|| update_id.chars().take(8).collect());

    let out_dir = PathBuf::from(&dest_dir).join(&folder_tag);
    tokio::fs::create_dir_all(&out_dir)
        .await
        .map_err(|e| format!("Could not create updates folder '{}': {}", out_dir.display(), e))?;

    let total_files = urls.len();
    let mut all_downloaded = Vec::new();

    for (idx, url) in urls.iter().enumerate() {
        let raw_name = url.rsplit('/').next().unwrap_or("update.msu");
        let file_name = raw_name.split('?').next().unwrap_or("update.msu").to_string();
        let target_path = out_dir.join(&file_name);

        let resp = client
            .get(url)
            .send()
            .await
            .map_err(|e| format!("Failed starting download for {}: {}", file_name, e))?;

        if !resp.status().is_success() {
            return Err(format!(
                "Download failed for {} with HTTP {}",
                file_name,
                resp.status()
            ));
        }

        let total_bytes = resp.content_length().unwrap_or(0);
        let mut file = tokio::fs::File::create(&target_path)
            .await
            .map_err(|e| format!("Failed creating {}: {}", target_path.display(), e))?;

        let mut downloaded: u64 = 0;
        let mut last_pct: u8 = 255;
        let mut stream = resp.bytes_stream();

        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res.map_err(|e| format!("Download stream error: {}", e))?;
            file.write_all(&chunk)
                .await
                .map_err(|e| format!("Disk write error: {}", e))?;
            downloaded += chunk.len() as u64;

            let pct = if total_bytes > 0 {
                ((downloaded as f64 / total_bytes as f64) * 100.0).min(100.0) as u8
            } else {
                0
            };

            if pct != last_pct {
                last_pct = pct;
                let _ = app.emit(
                    "update://progress",
                    UpdateDownloadProgress {
                        update_id: update_id.clone(),
                        file_name: file_name.clone(),
                        file_index: idx + 1,
                        total_files,
                        downloaded_bytes: downloaded,
                        total_bytes,
                        percent: pct,
                        status: "downloading".into(),
                    },
                );
            }
        }

        file.flush().await.map_err(|e| e.to_string())?;
        all_downloaded.push(target_path.display().to_string());
    }

    // When Microsoft bundles a prior checkpoint MSU (e.g. kb5043080) alongside the target monthly LCU,
    // keep the checkpoint file in the same folder on disk but pass ONLY the target MSU to DISM /Add-Package.
    let target_files: Vec<String> = if all_downloaded.len() > 1 {
        let non_checkpoint: Vec<String> = all_downloaded
            .iter()
            .filter(|p| !p.to_ascii_lowercase().contains("kb5043080"))
            .cloned()
            .collect();
        if non_checkpoint.is_empty() {
            all_downloaded.clone()
        } else {
            non_checkpoint
        }
    } else {
        all_downloaded.clone()
    };

    let _ = app.emit(
        "update://progress",
        UpdateDownloadProgress {
            update_id: update_id.clone(),
            file_name: format!(
                "Downloaded {} file(s) to {} (queued target MSU)",
                all_downloaded.len(),
                folder_tag
            ),
            file_index: total_files,
            total_files,
            downloaded_bytes: 0,
            total_bytes: 0,
            percent: 100,
            status: "completed".into(),
        },
    );

    Ok(UpdateDownloadResult {
        update_id,
        downloaded_files: target_files,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_microsoft_update_catalog_rows() {
        let html = r#"
<table id="ctl00_catalogBody_updateMatches">
  <tr id="11111111-2222-3333-4444-555555555555_R0">
    <td><input type="checkbox" /></td>
    <td><a href="javascript:void(0)">2026-12 Cumulative Update for Windows 11 Version 24H2 for x64-based Systems (KB5071234)</a></td>
    <td>Windows 11</td>
    <td>Security Updates</td>
    <td>12/8/2026</td>
    <td>n/a</td>
    <td>3.12 GB</td>
  </tr>
  <tr id="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee_R1">
    <td><input type="checkbox" /></td>
    <td><a href="javascript:void(0)">2026-11 Cumulative Update Preview for Windows 11 Version 24H2 for x64-based Systems (KB5069999)</a></td>
    <td>Windows 11</td>
    <td>Updates</td>
    <td>11/24/2026</td>
    <td>n/a</td>
    <td>2.95 GB</td>
  </tr>
</table>
"#;
        let items = parse_catalog_search_html(html);
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].kb_number, "KB5071234");
        assert!(items[0].is_cumulative_os);
        assert!(!items[0].is_preview);
        assert_eq!(items[0].size_display, "3.12 GB");
        assert!(items[1].is_preview);
    }

    #[test]
    fn parses_checkpoint_and_lcu_msu_urls_from_download_dialog() {
        let dialog = r#"
downloadInformation[0].files[0].url = 'https://catalog.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/abc/windows11.0-kb5043080-x64_checkpoint.msu';
downloadInformation[0].files[1].url = 'https://catalog.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/def/windows11.0-kb5071234-x64_monthly.msu';
"#;
        let urls = parse_download_dialog_urls(dialog);
        assert_eq!(urls.len(), 2);
        assert!(urls[0].ends_with("checkpoint.msu"));
        assert!(urls[1].ends_with("monthly.msu"));
    }
}
