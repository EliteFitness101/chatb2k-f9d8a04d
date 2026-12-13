# No Cappn Telegram recruitment and ManyChat integration audit

Date: 2026-12-13
Scope: read-only audit of the production No Cappn agency, Telegram bot registry and ManyChat integration references.

## No Cappn production state

- Agency `no-cappn` exists and is active.
- Current agency records: 0 campaigns, 0 campaign assets, 0 linked Telegram identities and 0 No Cappn publish dispatches.
- The No Cappn Telegram approval path exists in source, but no agency Telegram identity is linked in production.
- The client recruitment bot has not been provisioned as a ChatB2K managed child bot.

## EliteNGRecruitBot registry evidence

The production registry contains two legacy Telegram social-destination rows with `metadata.bot_username=EliteNGRecruitBot`:

- Active destination: `@resonanceelite`, display name `Resonance Elite — Elite NG Recruitment`, marked verified on 2026-11-19. Its credential reference is `telegram_bot_01_token`.
- Inactive destination: external channel ID `8040696419`, display name `Elite Academy`, marked `bot_not_authorized_to_post` on 2026-11-19.

The separate `client_bot_registry` has legacy descriptor rows for EliteNGRecruitBot with `bot_id=null` and `managed_by_master=false`; there is no numeric Telegram bot identity, managed-bot provisioning job, or ChatB2K child webhook receipt associated with that username. Therefore the destination's 2026-11-19 verification is historical registry evidence, not a fresh live Telegram API verification. The same registry contains two active No Cappn child-bot records (`noble_tera_bot` and `noble_terr_bot`), but both list the internal administrator's Telegram identity as owner rather than the client. They are not evidence of client-owned recruitment automation.

The supplied `https://t.me/nakamula47` relationship does not appear in the No Cappn agency, destination or managed-bot records. It cannot currently be asserted as the bot's verified owner, operator or destination.

## Telegram fan-out

The deployed `buffer-publisher` Edge Function (version 164) contains an idempotent Telegram fan-out stage that persists Telegram child queue items before attempting Buffer publication. This confirms the fan-out stage is decoupled from Buffer success. However, it currently selects every active, globally verified Telegram destination; it is not scoped to a No Cappn agency. The active global destinations include other ResoFit/Elite destinations. Do not enable `fanout_to_telegram` for No Cappn until an agency-specific destination allowlist and client-authorized destination are implemented. This prevents No Cappn footage from being distributed to unrelated channels.

## ManyChat

The public `@ManyChatBot` account is Manychat's Telegram bot. It is not proof that a No Cappn Manychat workspace is connected. No Manychat account connection, token reference, webhook registration or No Cappn Manychat automation record was found in the inspected project/database.

Manychat's documented Telegram connection flow accepts a newly created bot or an existing bot token copied from BotFather. Telegram's Bot API has one configured webhook URL per bot. Connecting the same bot token to Manychat can replace the webhook currently used by ChatB2K; the two systems must not independently call `setWebhook` for the same bot.

## Safe integration design

Preferred design if ManyChat is required:
1. Keep the client-owned recruitment bot connected to ManyChat as its Telegram update receiver.
2. Add a signed ManyChat External Request action to send consented recruitment lead events to a ChatB2K intake endpoint.
3. Persist leads with source, campaign, consent and qualification state; route qualified leads to the client's authorized Telegram destination.
4. Keep ChatB2K's media approvals and publishing bot separate from the ManyChat conversational bot.
5. Never overwrite the bot webhook or expose a bot token in the browser/dashboard.

Alternative: provision a separate ChatB2K-managed recruitment bot through the existing Telegram managed-bot confirmation flow, with the client creating and owning the bot from their Telegram account. In this mode, do not connect that same bot token to ManyChat unless a single receiver/bridge design is explicitly implemented.

## Required client-side confirmations before activation

- Confirm whether `@EliteNGRecruitBot` is to remain the existing recruitment bot or whether the client will create a new managed bot.
- Confirm whether `@nakamula47` is the client's Telegram account, a destination group/channel, or another operator. Do not infer this from the URL.
- Confirm the target Telegram group/channel and add the chosen posting bot with the required posting permissions.
- Confirm which ManyChat workspace owns the automation and whether ManyChat or ChatB2K is to be the single Telegram update receiver.
- Do not publish, message candidates, change webhook ownership, or alter existing bot credentials until these confirmations are complete.

## Telegram managed-bot onboarding already present

The ChatB2K onboarding route validates Telegram Mini App signed identity, checks the authorized administrator and manager-bot permission, stores the onboarding request, then returns Telegram's native managed-bot creation link. Token retrieval, Vault storage, child webhook registration and registry activation occur only after Telegram delivers the managed-bot confirmation. This flow is implemented, but it has not been completed for `EliteNGRecruitBot`.
