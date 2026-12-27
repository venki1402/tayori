-- Two-way Slack, step 1: a team group can be tied to one Slack channel, and
-- the bot posts the show there as an MP3 with the written summary.

-- The channel sits next to the webhook, where no browser can read it.
-- Unique: a channel belongs to one group, so a second owner cannot point
-- their group at a channel that is already connected.
alter table public.group_secrets
  add column slack_channel_id text unique
    check (slack_channel_id ~ '^[CG][A-Z0-9]{8,20}$');

-- A channel hears one show, so it gets one language.
alter table public.groups
  add column slack_lang public.lang_code not null default 'en-IN';

notify pgrst, 'reload schema';
