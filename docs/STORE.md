# Publishing Trenta e Lode on the Microsoft Store

The Store version is the same app, packaged as `.appx`. Microsoft signs it, so Windows' Smart App Control does not block it, and the Store installs every update by itself. The GitHub installer stays available for people who prefer it.

**Cost:** free. Microsoft removed the developer registration fee for individuals in September 2025. You only verify your identity (a photo ID and a selfie).

## 1. Create the developer account (once)

1. Go to <https://developer.microsoft.com/en-us/store/register> and sign in with your personal Microsoft account.
2. Choose **Individual developer**, fill in your details and verify your identity.
3. Approval is usually quick, but can take a few days.

## 2. Reserve the name and copy the identity (once)

1. In **Partner Center** → **Apps and games** → **New product** → **MSIX or PWA app**, reserve the name **Trenta e Lode**.
2. Open the app → **Product management** → **Product identity**. Copy these three values into `package.json` → `build.appx`:

| Partner Center | `package.json` → `build.appx` |
|---|---|
| Package/Identity/Name | `identityName` |
| Package/Identity/Publisher (starts with `CN=`) | `publisher` |
| Package/Properties/PublisherDisplayName | `publisherDisplayName` |

## 3. Build the package (every release)

```
npm run dist:store
```

The result is `dist/Trenta-e-Lode-<version>-store.appx`. Its version must be higher than the last one uploaded, so raise `version` in `package.json` as for any release.

## 4. Submit

In Partner Center, open the app and start a **submission**:

- **Pricing and availability:** Free; choose the markets (all, or the ones you want).
- **Properties:** category **Education**. Privacy policy URL: <https://github.com/mada-droid/trenta-e-lode/blob/main/PRIVACY.md>.
- **Age ratings:** fill in the questionnaire. The app has no violence and no purchases. It can open websites (YouTube, AI chats), so answer "yes" to unrestricted web access.
- **Packages:** upload the `.appx`.
- **Store listings (English):** description, at least one screenshot (1366×768 or larger; the app's own screenshots work), and the app icon.
- **Submission options**, notes for certification: "Electron desktop app (full trust). The app opens AI websites (ChatGPT, Claude, Gemini) in its own window when the user asks; sign-in uses the user's own account."

Certification usually takes 1–3 days. After that, the Store page link can be shared.

## Updates

For each new version: raise the version, run `npm run dist:store`, and create a new submission with the new `.appx`. Store users get it automatically. In the Store version the app's own update check is turned off (Settings → Updates says so).
