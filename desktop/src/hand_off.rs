//! Which links the window may open in other apps.

use url::Url;

/// Accepts only the three kinds of link that `src/core/send.ts` builds. Anything
/// else, such as `file:`, could start programs on this computer.
pub fn check(input: &str) -> Option<Url> {
    let url = Url::parse(input).ok()?;
    let allowed = match url.scheme() {
        "sms" | "mailto" => url.cannot_be_a_base(),
        "https" => {
            url.host_str() == Some("wa.me")
                && url.port().is_none()
                && url.username().is_empty()
                && url.password().is_none()
        }
        _ => false,
    };
    allowed.then_some(url)
}

#[cfg(test)]
mod tests {
    use super::check;

    #[test]
    fn accepts_what_the_app_builds_unchanged() {
        for link in [
            "sms:+15550100?body=On%20my%20way%20%F0%9F%8F%83",
            "sms:+15550100&body=a%26b",
            "mailto:a%2Bb@x.co?subject=Hi&body=Hi",
            "https://wa.me/447700900123?text=Yes%20%F0%9F%91%8D",
        ] {
            assert_eq!(check(link).expect(link).as_str(), link);
        }
    }

    #[test]
    fn rejects_everything_else() {
        for link in [
            "file:///etc/passwd",
            "http://wa.me/1",
            "https://wa.me.evil.com/1",
            "https://evil.com/wa.me",
            "https://wa.me@evil.com/1",
            "https://user@wa.me/1",
            "https://wa.me:8443/1",
            "sms://host/path",
            "javascript:alert(1)",
            "ms-msdt:/id",
            "C:\\Windows\\System32\\calc.exe",
            "/usr/bin/xterm",
            "--help",
            "",
        ] {
            assert!(check(link).is_none(), "{link}");
        }
    }
}
