---
name: uzbek-phone-marketplace
description: Build an eBay-style consumer marketplace in 100% Uzbek for Used, Refurbished, New, and Other phones/electronics with individual owner uploads, P2P chat, price offers with clear expiry, spam prevention, and IMEI masking.
---

# Uzbek Phone Marketplace Skill

## Core Rules
1. **100% Uzbek UI**: Every visible UI label, navigation item, button, badge, filter, modal, empty state, validation message, toast notification, and seed listing must be written in natural, clean Uzbek. Never leave untranslated English UI strings or SaaS back-office telemetry widgets on the storefront.
2. **eBay-Style Consumer Storefront**: Design a consumer marketplace storefront (sticky search bar with category/condition selector, filter rail, sort bar, multi-column listing grid, and listing detail view) rather than an admin/analytics dashboard.
3. **Shop + Individual Owner Uploads**: Support both `Do‘kon` (shops) and `Shaxsiy sotuvchi` (individual phone/device owners) uploading `Ishlatilgan`, `Qayta tiklangan`, `Yangi`, and `Boshqa` items with condition tiers, battery health %, defect notes, photos, and moderation statuses (`Tekshiruvda`, `Tasdiqlangan`, `Sotilgan`, `Rad etilgan`).
4. **IMEI Privacy Masking**: Store full IMEI/serial privately for owner/moderator verification, and NEVER expose raw unmasked IMEI on public listing cards or public views—always display a masked preview such as `3568****9012` alongside IMEI registration status.
5. **Offer Anti-Spam & Clear Offer Expiry**:
   - Allow at most **1 active pending offer (`Kutilmoqda`)** per buyer per listing at a time. If a buyer already has an active pending offer on that item, show a clear Uzbek notice and let them withdraw (`Taklifni qaytarish`) or update/revise (`Taklifni yangilash`) it instead of spamming repeated offers.
   - Attach an explicit `expiresAt` timestamp (default 24 hours, configurable) to every offer, show a clear Uzbek expiration countdown/deadline (`Amal qilish muddati` / `Muddati tugash vaqti`), and automatically transition expired offers to `Muddati tugagan` so expired offers cannot be accepted.
6. **P2P Chat & Offers**: Tie buyer–seller chat threads directly to a specific listing with timestamps, quick Uzbek starter chips, and inline offer status updates (`Kutilmoqda`, `Qabul qilindi`, `Rad etildi`, `Qarshi taklif`, `Taklif qaytarildi`, `Muddati tugagan`).
