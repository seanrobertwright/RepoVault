-- The instance settings that the Settings → Instance page saves: the SearXNG address, the
-- paths of the AI command-line tools and Langfuse. One row per setting that has a value.
-- `value` is the text itself, except for secrets, which are encrypted with the field key.
-- The allowlist, which the same page saves, is in `allowlist_entry`.
CREATE TABLE "instance_setting" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL
);
