# عناوين الإيميلات

انسخ كل عنوان لخانة Subject heading للقالب المقابل بـ Supabase. العنوان والقالب بيطلعوا إنجليزي لمن يستخدم التطبيق بالإنجليزي، وعربي لغيره.

| القالب | العنوان |
|---|---|
| `confirmation.html` | {{ if eq (printf "%v" .Data.lang) "en" }}Your Inzal activation code: {{ .Token }}{{ else }}رمز تفعيل حسابك بإنزال: {{ .Token }}{{ end }} |
| `recovery.html` | {{ if eq (printf "%v" .Data.lang) "en" }}Your Inzal password reset code{{ else }}رمز استرجاع كلمة السر بإنزال{{ end }} |
| `email_change.html` | {{ if eq (printf "%v" .Data.lang) "en" }}Confirm your Inzal email change{{ else }}تأكيد تغيير إيميلك بإنزال{{ end }} |
| `reauthentication.html` | {{ if eq (printf "%v" .Data.lang) "en" }}Your Inzal verification code: {{ .Token }}{{ else }}رمز التحقق بإنزال: {{ .Token }}{{ end }} |
