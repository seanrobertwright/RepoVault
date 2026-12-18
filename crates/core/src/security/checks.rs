//! The checks a security scan can run, and what a finding is.

use std::{fmt, str::FromStr};

use serde::{Deserialize, Serialize};
use specta::Type;

/// One check of a scan, by the ID the UI and the database use.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "kebab-case")]
pub enum Check {
    Secrets,
    Executables,
    SupplyChain,
    License,
    DependencyHealth,
    CustomRules,
    Dependabot,
    CodeScanning,
    Sbom,
    SkillAudit,
}

/// Where a check looks: at the downloaded files, or at what GitHub's API says.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Group {
    Local,
    GitHub,
}

impl Check {
    /// Every check, in the order the UI lists them.
    pub const ALL: [Self; 10] = [
        Self::Secrets,
        Self::Executables,
        Self::SupplyChain,
        Self::License,
        Self::DependencyHealth,
        Self::CustomRules,
        Self::Dependabot,
        Self::CodeScanning,
        Self::Sbom,
        Self::SkillAudit,
    ];

    pub fn id(self) -> &'static str {
        match self {
            Self::Secrets => "secrets",
            Self::Executables => "executables",
            Self::SupplyChain => "supply-chain",
            Self::License => "license",
            Self::DependencyHealth => "dependency-health",
            Self::CustomRules => "custom-rules",
            Self::Dependabot => "dependabot",
            Self::CodeScanning => "code-scanning",
            Self::Sbom => "sbom",
            Self::SkillAudit => "skill-audit",
        }
    }

    /// The name that findings and the UI show.
    pub fn name(self) -> &'static str {
        match self {
            Self::Secrets => "Secrets Detection",
            Self::Executables => "Executables & Hooks",
            Self::SupplyChain => "Supply Chain Risks",
            Self::License => "License Compliance",
            Self::DependencyHealth => "Dependency Health",
            Self::CustomRules => "Custom Rules",
            Self::Dependabot => "Dependabot Vulnerabilities",
            Self::CodeScanning => "Code Scanning Alerts",
            Self::Sbom => "SBOM / Dependency Inventory",
            Self::SkillAudit => "Skill Security Audit",
        }
    }

    pub fn group(self) -> Group {
        match self {
            Self::Dependabot | Self::CodeScanning | Self::Sbom => Group::GitHub,
            _ => Group::Local,
        }
    }

    /// Whether the Rust backend runs this check. The others haven't moved from the
    /// TypeScript backend yet (#65), so a scan that asks for one says that it didn't run.
    pub fn has_moved(self) -> bool {
        matches!(self, Self::Secrets | Self::License | Self::DependencyHealth)
    }
}

impl fmt::Display for Check {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.id())
    }
}

/// The ID isn't one of a check.
#[derive(Debug, PartialEq, Eq, thiserror::Error)]
#[error("{0:?} is not a check")]
pub struct UnknownCheck(pub String);

impl FromStr for Check {
    type Err = UnknownCheck;

    fn from_str(id: &str) -> Result<Self, Self::Err> {
        Self::ALL
            .into_iter()
            .find(|check| check.id() == id)
            .ok_or_else(|| UnknownCheck(id.to_owned()))
    }
}

#[derive(
    Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Type,
)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Critical,
    High,
    Medium,
    Low,
    Info,
}

/// What the user made of a finding.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum FindingStatus {
    Open,
    Acknowledged,
    Dismissed,
}

/// One problem a check found, as reports keep it in their `findings` JSON. The fields
/// are in the order the TypeScript code wrote them.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    pub test_id: String,
    pub test_name: String,
    pub severity: Severity,
    pub message: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line: Option<i32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code_snippet: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub remediation: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<FindingStatus>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub review_note: Option<String>,
    /// ISO text, as the review wrote it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reviewed_at: Option<String>,
    /// `auto` when a dismissal was carried over from an earlier report.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dismissed_from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub previous_report_id: Option<String>,
}

impl Finding {
    pub(crate) fn new(check: Check, severity: Severity, message: impl Into<String>) -> Self {
        Self::named(check.id(), check.name(), severity, message)
    }

    pub(crate) fn named(
        test_id: &str,
        test_name: &str,
        severity: Severity,
        message: impl Into<String>,
    ) -> Self {
        Self {
            test_id: test_id.to_owned(),
            test_name: test_name.to_owned(),
            severity,
            message: message.into(),
            file: None,
            line: None,
            code_snippet: None,
            remediation: None,
            status: None,
            review_note: None,
            reviewed_at: None,
            dismissed_from: None,
            previous_report_id: None,
        }
    }

    pub(crate) fn in_file(mut self, file: impl Into<String>) -> Self {
        self.file = Some(file.into());
        self
    }

    pub(crate) fn at_line(mut self, line: usize, snippet: String) -> Self {
        self.line = Some(i32::try_from(line).unwrap_or(i32::MAX));
        self.code_snippet = Some(snippet);
        self
    }

    pub(crate) fn fix(mut self, remediation: impl Into<String>) -> Self {
        self.remediation = Some(remediation.into());
        self
    }
}
