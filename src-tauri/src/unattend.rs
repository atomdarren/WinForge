use crate::models::ProjectConfig;

fn xml_escape(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// Generates a Windows 10/11 compliant `autounattend.xml` answer file.
pub fn generate_autounattend_xml(cfg: &ProjectConfig) -> String {
    let u = &cfg.unattend;
    let lang = if u.language.trim().is_empty() {
        "en-US"
    } else {
        u.language.trim()
    };
    let kbd = if u.keyboard_layout.trim().is_empty() {
        "0409:00000409"
    } else {
        u.keyboard_layout.trim()
    };
    let tz = if u.timezone.trim().is_empty() {
        "UTC"
    } else {
        u.timezone.trim()
    };

    let mut pe_commands: Vec<(usize, String, String)> = Vec::new();
    let mut order = 1usize;

    if u.bypass_tpm {
        pe_commands.push((
            order,
            "Bypass TPM 2.0 check".into(),
            r#"reg add "HKLM\SYSTEM\Setup\LabConfig" /v BypassTPMCheck /t REG_DWORD /d 1 /f"#.into(),
        ));
        order += 1;
    }
    if u.bypass_secure_boot {
        pe_commands.push((
            order,
            "Bypass Secure Boot check".into(),
            r#"reg add "HKLM\SYSTEM\Setup\LabConfig" /v BypassSecureBootCheck /t REG_DWORD /d 1 /f"#
                .into(),
        ));
        order += 1;
    }
    if u.bypass_ram {
        pe_commands.push((
            order,
            "Bypass RAM check".into(),
            r#"reg add "HKLM\SYSTEM\Setup\LabConfig" /v BypassRAMCheck /t REG_DWORD /d 1 /f"#.into(),
        ));
        order += 1;
    }
    if u.bypass_cpu {
        pe_commands.push((
            order,
            "Bypass CPU check".into(),
            r#"reg add "HKLM\SYSTEM\Setup\LabConfig" /v BypassCPUCheck /t REG_DWORD /d 1 /f"#.into(),
        ));
        order += 1;
    }
    if u.bypass_storage {
        pe_commands.push((
            order,
            "Bypass Storage check".into(),
            r#"reg add "HKLM\SYSTEM\Setup\LabConfig" /v BypassStorageCheck /t REG_DWORD /d 1 /f"#
                .into(),
        ));
        order += 1;
    }
    if u.disable_bitlocker {
        pe_commands.push((
            order,
            "Prevent automatic BitLocker Device Encryption".into(),
            r#"reg add "HKLM\SYSTEM\CurrentControlSet\Control\BitLocker" /v PreventDeviceEncryption /t REG_DWORD /d 1 /f"#.into(),
        ));
    }

    let pe_run_sync = if pe_commands.is_empty() {
        String::new()
    } else {
        let items: String = pe_commands
            .iter()
            .map(|(ord, desc, cmd)| {
                format!(
                    r#"        <RunSynchronousCommand wcm:action="add">
          <Order>{ord}</Order>
          <Description>{desc}</Description>
          <Path>{cmd}</Path>
        </RunSynchronousCommand>"#,
                    ord = ord,
                    desc = xml_escape(desc),
                    cmd = xml_escape(cmd)
                )
            })
            .collect::<Vec<_>>()
            .join("\n");
        format!("      <RunSynchronous>\n{}\n      </RunSynchronous>\n", items)
    };

    let product_key_block = if u.product_key.trim().is_empty() {
        "        <ProductKey>\n          <Key></Key>\n          <WillShowUI>OnError</WillShowUI>\n        </ProductKey>".to_string()
    } else {
        format!(
            "        <ProductKey>\n          <Key>{}</Key>\n          <WillShowUI>Never</WillShowUI>\n        </ProductKey>",
            xml_escape(u.product_key.trim())
        )
    };

    // WinForge always exports the selected edition into a single-index install.wim / install.esd (Index 1).
    let image_install_block = if u.auto_select_edition {
        r#"      <ImageInstall>
        <OSImage>
          <InstallFrom>
            <MetaData wcm:action="add">
              <Key>/IMAGE/INDEX</Key>
              <Value>1</Value>
            </MetaData>
          </InstallFrom>
          <WillShowUI>OnError</WillShowUI>
        </OSImage>
      </ImageInstall>
"#
        .to_string()
    } else {
        String::new()
    };

    let mut specialize_cmds: Vec<(usize, String, String)> = Vec::new();
    let mut sp_order = 1usize;
    if u.bypass_nro {
        specialize_cmds.push((
            sp_order,
            "Enable BypassNRO for offline local accounts".into(),
            r#"reg add "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\OOBE" /v BypassNRO /t REG_DWORD /d 1 /f"#.into(),
        ));
        sp_order += 1;
    }
    if u.disable_bitlocker {
        specialize_cmds.push((
            sp_order,
            "Disable automatic BitLocker encryption".into(),
            r#"reg add "HKLM\SYSTEM\CurrentControlSet\Control\BitLocker" /v PreventDeviceEncryption /t REG_DWORD /d 1 /f"#.into(),
        ));
    }

    let specialize_run_sync = if specialize_cmds.is_empty() {
        String::new()
    } else {
        let items: String = specialize_cmds
            .iter()
            .map(|(ord, desc, cmd)| {
                format!(
                    r#"        <RunSynchronousCommand wcm:action="add">
          <Order>{ord}</Order>
          <Description>{desc}</Description>
          <Path>{cmd}</Path>
        </RunSynchronousCommand>"#,
                    ord = ord,
                    desc = xml_escape(desc),
                    cmd = xml_escape(cmd)
                )
            })
            .collect::<Vec<_>>()
            .join("\n");
        format!(
            r#"    <component name="Microsoft-Windows-Deployment" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
      <RunSynchronous>
{}
      </RunSynchronous>
    </component>
"#,
            items
        )
    };

    let computer_name = xml_escape(&sanitize_computer_name(&u.computer_name));

    let user_accounts_block = if u.create_local_user && !u.username.trim().is_empty() {
        let uname = xml_escape(u.username.trim());
        let pwd = xml_escape(&u.password);
        format!(
            r#"      <UserAccounts>
        <LocalAccounts>
          <LocalAccount wcm:action="add">
            <Name>{uname}</Name>
            <DisplayName>{uname}</DisplayName>
            <Group>Administrators</Group>
            <Password>
              <Value>{pwd}</Value>
              <PlainText>true</PlainText>
            </Password>
          </LocalAccount>
        </LocalAccounts>
      </UserAccounts>
"#
        )
    } else {
        String::new()
    };

    let autologon_block = if u.create_local_user && u.auto_logon && !u.username.trim().is_empty() {
        let uname = xml_escape(u.username.trim());
        let pwd = xml_escape(&u.password);
        format!(
            r#"      <AutoLogon>
        <Enabled>true</Enabled>
        <Username>{uname}</Username>
        <LogonCount>1</LogonCount>
        <Password>
          <Value>{pwd}</Value>
          <PlainText>true</PlainText>
        </Password>
      </AutoLogon>
"#
        )
    } else {
        String::new()
    };

    let first_logon_block = r#"      <FirstLogonCommands>
        <SynchronousCommand wcm:action="add">
          <Order>1</Order>
          <Description>Run WinForge FirstLogon post-setup script</Description>
          <CommandLine>powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SystemRoot%\Setup\Scripts\FirstLogon.ps1"</CommandLine>
          <RequiresUserInput>false</RequiresUserInput>
        </SynchronousCommand>
      </FirstLogonCommands>
"#;

    let protect_pc = if u.skip_oobe_privacy { "3" } else { "1" };

    format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by WinForge Custom Windows ISO & WIM Creator -->
<unattend xmlns="urn:schemas-microsoft-com:unattend" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
  <settings pass="windowsPE">
    <component name="Microsoft-Windows-International-Core-WinPE" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <SetupUILanguage>
        <UILanguage>{lang}</UILanguage>
      </SetupUILanguage>
      <InputLocale>{kbd}</InputLocale>
      <SystemLocale>{lang}</SystemLocale>
      <UILanguage>{lang}</UILanguage>
      <UILanguageFallback>en-US</UILanguageFallback>
      <UserLocale>{lang}</UserLocale>
    </component>
    <component name="Microsoft-Windows-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
{pe_run_sync}{image_install_block}      <UserData>
        <AcceptEula>{accept_eula}</AcceptEula>
{product_key_block}
      </UserData>
    </component>
  </settings>

  <settings pass="specialize">
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <ComputerName>{computer_name}</ComputerName>
      <TimeZone>{tz}</TimeZone>
    </component>
{specialize_run_sync}  </settings>

  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-International-Core" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <InputLocale>{kbd}</InputLocale>
      <SystemLocale>{lang}</SystemLocale>
      <UILanguage>{lang}</UILanguage>
      <UILanguageFallback>en-US</UILanguageFallback>
      <UserLocale>{lang}</UserLocale>
    </component>
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <OOBE>
        <HideEULAPage>{skip_eula}</HideEULAPage>
        <HideLocalAccountScreen>{hide_local}</HideLocalAccountScreen>
        <HideOEMRegistrationScreen>true</HideOEMRegistrationScreen>
        <HideOnlineAccountScreens>{bypass_nro}</HideOnlineAccountScreens>
        <HideWirelessSetupInOOBE>{skip_net}</HideWirelessSetupInOOBE>
        <ProtectYourPC>{protect_pc}</ProtectYourPC>
      </OOBE>
{user_accounts_block}{autologon_block}{first_logon_block}    </component>
  </settings>
</unattend>
"#,
        lang = xml_escape(lang),
        kbd = xml_escape(kbd),
        pe_run_sync = pe_run_sync,
        image_install_block = image_install_block,
        accept_eula = if u.skip_eula { "true" } else { "false" },
        product_key_block = product_key_block,
        computer_name = computer_name,
        tz = xml_escape(tz),
        specialize_run_sync = specialize_run_sync,
        skip_eula = if u.skip_eula { "true" } else { "false" },
        hide_local = if u.create_local_user { "true" } else { "false" },
        bypass_nro = if u.bypass_nro { "true" } else { "false" },
        skip_net = if u.skip_oobe_network { "true" } else { "false" },
        protect_pc = protect_pc,
        user_accounts_block = user_accounts_block,
        autologon_block = autologon_block,
        first_logon_block = first_logon_block,
    )
}

/// Sanitizes a Windows NetBIOS computer name for `autounattend.xml`.
/// Windows `Microsoft-Windows-Shell-Setup` ONLY allows a lone `*` wildcard (never `CORP-*`),
/// or a 1-15 character ASCII alphanumeric/hyphen name that is not all digits.
pub fn sanitize_computer_name(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains('*') {
        return "*".to_string();
    }
    let cleaned: String = trimmed
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(15)
        .collect::<String>()
        .trim_matches('-')
        .to_string();
    if cleaned.is_empty() || cleaned.chars().all(|c| c.is_ascii_digit()) {
        "*".to_string()
    } else {
        cleaned
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::presets::default_project_config;

    #[test]
    fn generates_valid_unattend_with_bypasses() {
        let mut cfg = default_project_config();
        cfg.unattend.bypass_tpm = true;
        cfg.unattend.bypass_nro = true;
        cfg.unattend.username = "Admin&User".into();
        cfg.unattend.computer_name = "CORP-*".into();
        cfg.source.selected_index = 6;
        let xml = generate_autounattend_xml(&cfg);
        assert!(xml.contains("BypassTPMCheck"));
        assert!(xml.contains("BypassNRO"));
        assert!(xml.contains("Admin&amp;User"));
        assert!(xml.contains("<ComputerName>*</ComputerName>"));
        assert!(xml.contains("<Value>1</Value>"));
        assert!(xml.contains("<ProtectYourPC>3</ProtectYourPC>"));
        assert!(xml.contains("FirstLogon.ps1"));
    }

    #[test]
    fn sanitizes_computer_names_safely() {
        assert_eq!(sanitize_computer_name("CORP-*"), "*");
        assert_eq!(sanitize_computer_name("*"), "*");
        assert_eq!(sanitize_computer_name("CORP-WIN11"), "CORP-WIN11");
        assert_eq!(sanitize_computer_name("123456"), "*");
        assert_eq!(sanitize_computer_name("VERYLONGCOMPUTERNAME123"), "VERYLONGCOMPUTE");
    }
}
