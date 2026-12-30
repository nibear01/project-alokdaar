---
type: Help Article
title: "নোটিফিকেশন ও এসএমএস"
description: "অ্যাপে, ইমেইলে ও এসএমএসে খবর পাবেন; ইমেইল বা এসএমএস বন্ধ করা যায়, আর STATUS <নম্বর> লিখে আবেদনের অবস্থা জানা যায়।"
tags: [notifications, sms, email, নোটিফিকেশন, এসএমএস]
lang: bn
audience: [student, provider, donor]
translation: /en/notifications.md
status: stable
generated: { by: claude-code/opus-5.5, at: 2026-12-13T00:00:00Z }
stale_after: 2027-06-30T00:00:00Z
sources:
  - id: rules
    resource: https://github.com/nibear01/project-alokdaar/blob/main/docs/RULES.md
    title: Alokdaar product rules
  - id: notifications
    resource: https://github.com/nibear01/project-alokdaar/blob/main/documents/api-flows/notifications.md
    title: Notifications API flow
---

# সারসংক্ষেপ

গুরুত্বপূর্ণ খবর (অবস্থার পরিবর্তন, সাক্ষাৎকার, ডকুমেন্টের ফলাফল, পেমেন্ট) সাথে সাথে ঘণ্টা আইকনে ও পপ-আপে দেখা যায়, আর ইমেইল ও এসএমএসেও আসতে পারে। নোটিফিকেশন পাতায় ইমেইল বা এসএমএস বন্ধ করা যায়। অ্যাপের ভেতরের নোটিফিকেশন সবসময় চালু থাকে।

# এসএমএসে STATUS

নিবন্ধিত ফোন থেকে `STATUS <আবেদন নম্বর>` লিখে পাঠান, যেমন `STATUS 123`। আবেদনের অবস্থা ফিরতি এসএমএসে পাবেন। শুধু ওই ফোনে নিবন্ধিত আবেদনের উত্তর দেওয়া হয়।
