-- Terms chosen for the owner on 2026-12-28. Still drafts: the owner approves each one in admin.
UPDATE policy_versions SET body_en = substr(body_en, 1, instr(body_en, '## To be decided by the owner') - 1) || '## Who we are
Harsh Apex Digital Solutions, Galle, Sri Lanka. Write to us from the Contact page.

## Tax
The total on your order is all you pay. If a tax applies, the order shows it before you pay.

## Limit of liability
If we are responsible for a loss, we pay at most what you paid for the licence. This limit does not apply where the law does not allow it.

## Disputes
Write to us first, so we can try to settle it. Sri Lankan law applies, and Sri Lankan courts decide what we cannot settle.', body_si = substr(body_si, 1, instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') - 1) || '## අප ගැන
Harsh Apex Digital Solutions, ගාල්ල, ශ්‍රී ලංකාව. Contact පිටුවෙන් අපට ලියන්න.

## බදු
ඔබ ගෙවන්නේ ඇණවුමේ පෙන්වන මුළු මුදල පමණි. බද්දක් අදාළ නම් ගෙවීමට පෙර ඇණවුමේ පෙන්වයි.

## වගකීමේ සීමාව
පාඩුවකට අප වගකිව යුතු නම්, ගෙවන උපරිම මුදල ඔබ බලපත්‍රයට ගෙවූ මුදලයි. නීතියෙන් ඉඩ නොදෙන අවස්ථාවලට මෙම සීමාව අදාළ නොවේ.

## ආරවුල්
මුලින්ම අපට ලියන්න. එකඟතාවකට එන්න උත්සාහ කරමු. ශ්‍රී ලංකා නීතිය අදාළ වේ. විසඳාගත නොහැකි දේ ශ්‍රී ලංකාවේ අධිකරණ තීරණය කරයි.' WHERE kind = 'terms' AND approved_at IS NULL AND instr(body_en, '## To be decided by the owner') > 0 AND instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') > 0;
UPDATE policy_versions SET body_en = substr(body_en, 1, instr(body_en, '## To be decided by the owner') - 1) || '## How long we keep it
- Orders, payment references and receipts: six years, for our accounts.
- Licence and computer details: while the licence is in use.
- Support questions: until you ask us to delete them.

## Privacy questions
Write to the owner of Harsh Apex Digital Solutions from the Contact page.', body_si = substr(body_si, 1, instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') - 1) || '## තබා ගන්නා කාලය
- ඇණවුම්, ගෙවීම් අංක සහ රිසිට්පත්: අපගේ ගිණුම් සඳහා වසර හයක්.
- බලපත්‍ර සහ පරිගණක තොරතුරු: බලපත්‍රය භාවිත කරන තුරු.
- සහාය ප්‍රශ්න: ඔබ මකන ලෙස ඉල්ලන තුරු.

## පුද්ගලිකත්ව ප්‍රශ්න
Contact පිටුවෙන් Harsh Apex Digital Solutions හිමිකරුට ලියන්න.' WHERE kind = 'privacy' AND approved_at IS NULL AND instr(body_en, '## To be decided by the owner') > 0 AND instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') > 0;
UPDATE policy_versions SET body_en = substr(body_en, 1, instr(body_en, '## To be decided by the owner') - 1) || '## Other refunds
Ask within 7 days of paying. We return the full amount if
- you have not activated the licence yet, or
- the software does not work on a computer that meets the requirements, and we cannot fix it.

After activation we do not return the money for a change of mind. We do not take card fees out of a refund.', body_si = substr(body_si, 1, instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') - 1) || '## වෙනත් ආපසු ගෙවීම්
ගෙවා දින 7ක් ඇතුළත ඉල්ලන්න. සම්පූර්ණ මුදල ආපසු දෙන්නේ
- ඔබ තවම බලපත්‍රය සක්‍රිය කර නැත්නම්, හෝ
- අවශ්‍යතා සපුරන පරිගණකයක මෘදුකාංගය ක්‍රියා නොකර, අපට එය හැදිය නොහැකි නම්.

සක්‍රිය කළ පසු අදහස වෙනස් වීම නිසා මුදල් ආපසු නොදෙමු. ආපසු දෙන මුදලෙන් කාඩ් ගාස්තු අඩු නොකරමු.' WHERE kind = 'refund' AND approved_at IS NULL AND instr(body_en, '## To be decided by the owner') > 0 AND instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') > 0;
UPDATE policy_versions SET body_en = substr(body_en, 1, instr(body_en, '## To be decided by the owner') - 1) || '## Limit of liability
We pay at most what you paid for the licence, except where the law does not allow this limit.

## Selling your business
You may pass the licence to the new owner of the same business once. Write to us first with the order number.', body_si = substr(body_si, 1, instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') - 1) || '## වගකීමේ සීමාව
ගෙවන උපරිම මුදල ඔබ බලපත්‍රයට ගෙවූ මුදලයි. නීතියෙන් ඉඩ නොදෙන අවස්ථාවලට මෙය අදාළ නොවේ.

## ව්‍යාපාරය විකුණන විට
එම ව්‍යාපාරයේම නව හිමිකරුට බලපත්‍රය එක් වරක් මාරු කළ හැකිය. මුලින් ඇණවුම් අංකය සමඟ අපට ලියන්න.' WHERE kind = 'license' AND approved_at IS NULL AND instr(body_en, '## To be decided by the owner') > 0 AND instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') > 0;
UPDATE policy_versions SET body_en = substr(body_en, 1, instr(body_en, '## To be decided by the owner') - 1) || '## If automatic delivery fails
Write to support with the order number. We deliver by hand within one working day after the payment is confirmed. If we cannot, you get your money back.', body_si = substr(body_si, 1, instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') - 1) || '## ස්වයංක්‍රීය බෙදාහැරීම අසාර්ථක වුවහොත්
ඇණවුම් අංකය සමඟ සහාය අංශයට ලියන්න. ගෙවීම තහවුරු වී වැඩ කරන දිනක් ඇතුළත අප විසින්ම ලබා දෙමු. නොහැකි නම් මුදල් ආපසු දෙමු.' WHERE kind = 'delivery' AND approved_at IS NULL AND instr(body_en, '## To be decided by the owner') > 0 AND instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') > 0;
UPDATE policy_versions SET body_en = substr(body_en, 1, instr(body_en, '## To be decided by the owner') - 1) || '## When we answer
Monday to Friday, 9.00 to 17.00, except public holidays. We reply within two working days.

## How long it is included
- Standard: 3 months from the day you pay
- Professional: 12 months from the day you pay

Help with activation, and with faults in the version you bought, stays free after that.

## Paid help
We tell you the price first and start only when you agree.', body_si = substr(body_si, 1, instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') - 1) || '## පිළිතුරු දෙන වේලාව
සඳුදා සිට සිකුරාදා දක්වා, පෙ.ව. 9.00 සිට ප.ව. 5.00 දක්වා. රජයේ නිවාඩු දිනවල නැත. වැඩ කරන දින දෙකක් ඇතුළත පිළිතුරු දෙමු.

## ඇතුළත් කාලය
- Standard: ගෙවූ දින සිට මාස 3
- Professional: ගෙවූ දින සිට මාස 12

ඉන් පසුවත් සක්‍රිය කිරීමට සහ ඔබ මිලදී ගත් සංස්කරණයේ දෝෂවලට සහාය නොමිලේ.

## ගෙවා ලබා ගන්නා සහාය
මුලින් මිල කියමු. ඔබ එකඟ වූ පසු පමණක් පටන් ගනිමු.' WHERE kind = 'support' AND approved_at IS NULL AND instr(body_en, '## To be decided by the owner') > 0 AND instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') > 0;
UPDATE policy_versions SET body_en = substr(body_en, 1, instr(body_en, '## To be decided by the owner') - 1) || '## Update period
New versions are free for 12 months from the day you pay, for both packages.

## Older versions
Faults are fixed in the newest version. If the fault was in the version you bought, you get the fixed version free, even after 12 months.', body_si = substr(body_si, 1, instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') - 1) || '## යාවත්කාලීන කාලය
පැකේජ දෙකටම, ගෙවූ දින සිට මාස 12ක් අලුත් සංස්කරණ නොමිලේ.

## පැරණි සංස්කරණ
දෝෂ හදන්නේ අලුත්ම සංස්කරණයේය. දෝෂය ඔබ මිලදී ගත් සංස්කරණයේ තිබුණේ නම්, මාස 12කට පසුවත් හැදූ සංස්කරණය නොමිලේ ලැබේ.' WHERE kind = 'updates' AND approved_at IS NULL AND instr(body_en, '## To be decided by the owner') > 0 AND instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') > 0;
UPDATE policy_versions SET body_en = substr(body_en, 1, instr(body_en, '## To be decided by the owner') - 1) || '## Time and number of changes
We answer within two working days. Two changes a year are free. If you need more, write to us and we will look at the reason.', body_si = substr(body_si, 1, instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') - 1) || '## කාලය සහ මාරු ගණන
වැඩ කරන දින දෙකක් ඇතුළත පිළිතුරු දෙමු. වසරකට මාරු දෙකක් නොමිලේ. වැඩි ගණනක් අවශ්‍ය නම් අපට ලියන්න. හේතුව බලා තීරණය කරමු.' WHERE kind = 'activation' AND approved_at IS NULL AND instr(body_en, '## To be decided by the owner') > 0 AND instr(body_si, '## හිමිකරු තීරණය කළ යුතු දේ') > 0;
UPDATE policy_versions SET body_en = replace(body_en, 'This draft was written with the Personal Data Protection Act, No. 9 of 2022, as amended, in mind. A lawyer should confirm it before approval.', 'The Personal Data Protection Act, No. 9 of 2022, as amended, protects your personal data in Sri Lanka.'), body_si = replace(body_si, 'මෙම කෙටුම්පත සංශෝධිත 2022 අංක 9 දරන පුද්ගලික දත්ත ආරක්ෂණ පනත සැලකිල්ලට ගෙන ලියා ඇත. අනුමත කිරීමට පෙර නීතිඥයෙකු තහවුරු කළ යුතුය.', 'සංශෝධිත 2022 අංක 9 දරන පුද්ගලික දත්ත ආරක්ෂණ පනත ශ්‍රී ලංකාවේ ඔබේ පුද්ගලික දත්ත ආරක්ෂා කරයි.') WHERE kind = 'privacy' AND approved_at IS NULL;
UPDATE editions SET update_months = 12, support_months = CASE id WHEN 'professional' THEN 12 ELSE 3 END WHERE id IN ('standard', 'professional') AND update_months IS NULL AND support_months IS NULL;
