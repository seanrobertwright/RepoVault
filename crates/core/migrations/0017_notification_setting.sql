-- Whether the desktop app tells a user, with a Windows notification, when long work ends
-- while they are in another window. A user without a row has them on.
CREATE TABLE "notification_setting" (
    "user_id" TEXT NOT NULL PRIMARY KEY,
    "enabled" BOOLEAN NOT NULL,
    CONSTRAINT "notification_setting_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
