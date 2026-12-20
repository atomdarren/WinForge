//! Native Windows speech-to-WAV synthesizer (`System.Speech`) so the WebView2
//! frontend can process real spoken audio through the Web Audio Protoss Khala
//! DSP rack (reverse-reverb telepathic pre-echo, sub-harmonic Archon layer,
//! stereo psionic delay, and cathedral reverb).

/// Synthesizes `text` into a Base64-encoded PCM WAV buffer using Windows' built-in
/// `.NET System.Speech` synthesizer (no external downloads, no temp files, no console flash).
pub async fn synthesize_speech_wav(text: String) -> Result<String, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("Speech text is empty.".into());
    }

    #[cfg(target_os = "windows")]
    {
        use std::process::Stdio;
        use tokio::process::Command;

        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let ps_script = r#"
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voices = $synth.GetInstalledVoices() | Where-Object { $_.Enabled } | Select-Object -ExpandProperty VoiceInfo
$pick = $voices | Where-Object { $_.Gender -eq 'Male' -and $_.Culture.Name -like 'en*' } | Select-Object -First 1
if (-not $pick) { $pick = $voices | Where-Object { $_.Culture.Name -like 'en*' } | Select-Object -First 1 }
if ($pick) { $synth.SelectVoice($pick.Name) }
$synth.Rate = -1
$synth.Volume = 100
$ms = New-Object System.IO.MemoryStream
$synth.SetOutputToWaveStream($ms)
$synth.Speak($env:WINFORGE_TTS_TEXT)
$synth.Dispose()
[Console]::Out.Write([Convert]::ToBase64String($ms.ToArray()))
"#;

        let output = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                ps_script,
            ])
            .env("WINFORGE_TTS_TEXT", trimmed)
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .await
            .map_err(|e| format!("Failed launching PowerShell TTS: {}", e))?;

        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Windows TTS synthesis failed: {}", err.trim()));
        }

        let b64 = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if b64.is_empty() {
            return Err("Windows TTS returned empty audio stream.".into());
        }
        Ok(b64)
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = trimmed;
        Err("Native Windows WAV speech synthesis is only available on Windows hosts.".into())
    }
}
