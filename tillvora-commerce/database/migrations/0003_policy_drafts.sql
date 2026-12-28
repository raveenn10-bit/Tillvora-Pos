-- First drafts for the owner's review. They fill only drafts that are still empty.
UPDATE policy_versions SET body_en = 'These terms apply when you buy a TILLVORA POS licence from Harsh Apex Digital Solutions, Galle, Sri Lanka.

## What you buy
You buy a right to use the software. You do not buy the software itself. Your order shows the package, the number of computers and the price.

## Payment
- You pay once, in Sri Lankan rupees, by card on the Payments.lk page. There is no monthly fee.
- We accept the order when the payment provider confirms the payment to us.
- If a price was clearly wrong because of a mistake, we may cancel the order and return the full payment.

## Using the software
- Follow the Licence Agreement. Check your bills, tax settings and reports: you are responsible for your own accounts and tax returns.
- Card and QR payments in the software are records only. The software does not take card payments for your shop.
- A pharmacy must follow the rules of the National Medicines Regulatory Authority.

## Your legal rights
Nothing here removes a right that Sri Lankan consumer law gives you.

## To be decided by the owner
- Registered address and contact number
- Tax treatment
- Limit of liability, and which court or method settles disputes', body_si = 'ගාල්ල, Harsh Apex Digital Solutions වෙතින් TILLVORA POS බලපත්‍රයක් මිලදී ගන්නා විට මෙම කොන්දේසි අදාළ වේ.

## ඔබ මිලදී ගන්නා දේ
ඔබ මිලදී ගන්නේ මෘදුකාංගය භාවිත කිරීමේ අයිතියයි. මෘදුකාංගයේ හිමිකාරිත්වය නොවේ. පැකේජය, පරිගණක ගණන සහ මිල ඔබේ ඇණවුමේ සඳහන් වේ.

## ගෙවීම
- Payments.lk පිටුවේ කාඩ් මගින් ශ්‍රී ලංකා රුපියල් වලින් එක් වරක් ගෙවන්න. මාසික ගාස්තුවක් නැත.
- ගෙවීම් සමාගම ගෙවීම අපට තහවුරු කළ විට ඇණවුම පිළිගනිමු.
- මිලෙහි පැහැදිලි වැරදීමක් තිබුණොත් ඇණවුම අවලංගු කර සම්පූර්ණ මුදල ආපසු දිය හැකිය.

## මෘදුකාංගය භාවිතය
- බලපත්‍ර ගිවිසුම අනුගමනය කරන්න. බිල්පත්, බදු සැකසුම් සහ වාර්තා පරීක්ෂා කරන්න. ඔබේ ගිණුම් සහ බදු වාර්තා පිළිබඳ වගකීම ඔබ සතුය.
- මෘදුකාංගයේ කාඩ් සහ QR ගෙවීම් සටහන් පමණි. එය ඔබේ කඩයට කාඩ් ගෙවීම් ලබා නොගනී.
- ඔසුසලක් ජාතික ඖෂධ නියාමන අධිකාරියේ නීති පිළිපැදිය යුතුය.

## ඔබේ නීතිමය අයිතිවාසිකම්
ශ්‍රී ලංකාවේ පාරිභෝගික නීතියෙන් ලැබෙන කිසිදු අයිතියක් මෙයින් ඉවත් නොවේ.

## හිමිකරු තීරණය කළ යුතු දේ
- ලියාපදිංචි ලිපිනය සහ දුරකථන අංකය
- බදු
- වගකීමේ සීමාව සහ ආරවුල් විසඳන ආකාරය', created_at = unixepoch() WHERE kind = 'terms' AND version = 'draft' AND approved_at IS NULL AND body_en = '';
UPDATE policy_versions SET body_en = 'This policy explains what this website keeps about you.

## What we keep, and why
- Name, email address, and phone or shop name if you give them: to make your order, send your receipt and let you sign in.
- Order, payment reference and receipt: to prove the sale and handle refunds.
- Licence, computer label, a random computer identifier and the software version: to activate the licence.
- Questions you send to support.

## What we never receive
- Your card number, expiry date or security code. You enter them on the payment page.
- Your shop''s sales, stock, customers, staff passwords or backups. They stay on your computer.

## Who helps us
Payments.lk takes payments, Cloudflare hosts the website and database, and Resend sends email. They may process data outside Sri Lanka.

## Your choices
You can ask for a copy, a correction or deletion from your account page or by writing to us. We may have to keep order and payment records for as long as the law requires.

## The law
This draft was written with the Personal Data Protection Act, No. 9 of 2022, as amended, in mind. A lawyer should confirm it before approval.

## To be decided by the owner
- How long each record is kept
- Contact person for privacy questions', body_si = 'මෙම වෙබ් අඩවිය ඔබ ගැන තබා ගන්නා තොරතුරු මෙහි විස්තර වේ.

## තබා ගන්නා දේ සහ හේතුව
- නම, විද්‍යුත් තැපෑල, ඔබ දුන්නොත් දුරකථන අංකය හෝ කඩේ නම: ඇණවුම, රිසිට්පත සහ පිවිසීම සඳහා.
- ඇණවුම, ගෙවීම් අංකය සහ රිසිට්පත: විකිණීම සනාථ කිරීමට සහ ආපසු ගෙවීම් සඳහා.
- බලපත්‍රය, පරිගණකයේ ලේබලය, අහඹු හඳුනාගැනීමේ අංකය සහ මෘදුකාංග සංස්කරණය: සක්‍රිය කිරීම සඳහා.
- ඔබ සහාය අංශයට එවන ප්‍රශ්න.

## අපට කිසිදා නොලැබෙන දේ
- කාඩ් අංකය, කල් ඉකුත් වන දිනය හෝ ආරක්ෂක කේතය. ඒවා ඇතුළත් කරන්නේ ගෙවීම් පිටුවේය.
- ඔබේ කඩේ විකුණුම්, තොග, පාරිභෝගිකයන්, මුරපද හෝ උපස්ථ. ඒවා ඔබේ පරිගණකයේ පවතී.

## අපට සහාය වන සමාගම්
Payments.lk ගෙවීම් භාර ගනී. Cloudflare වෙබ් අඩවිය සහ දත්ත ගබඩාව පවත්වයි. Resend විද්‍යුත් තැපෑල යවයි. ඔවුන් ශ්‍රී ලංකාවෙන් පිටත දත්ත සැකසිය හැකිය.

## ඔබේ තේරීම්
ඔබේ ගිණුමෙන් හෝ අපට ලිවීමෙන් පිටපතක්, නිවැරදි කිරීමක් හෝ මකා දැමීමක් ඉල්ලිය හැකිය. නීතියෙන් නියම කරන කාලයක් ඇණවුම් සහ ගෙවීම් වාර්තා තබා ගැනීමට සිදු විය හැකිය.

## නීතිය
මෙම කෙටුම්පත සංශෝධිත 2022 අංක 9 දරන පුද්ගලික දත්ත ආරක්ෂණ පනත සැලකිල්ලට ගෙන ලියා ඇත. අනුමත කිරීමට පෙර නීතිඥයෙකු තහවුරු කළ යුතුය.

## හිමිකරු තීරණය කළ යුතු දේ
- එක් එක් වාර්තාව තබා ගන්නා කාලය
- පුද්ගලිකත්ව ප්‍රශ්න සඳහා සම්බන්ධ විය යුතු පුද්ගලයා', created_at = unixepoch() WHERE kind = 'privacy' AND version = 'draft' AND approved_at IS NULL AND body_en = '';
UPDATE policy_versions SET body_en = '## Before you buy
The software has an evaluation period. Try it with your own printer and products first.

## Cancelling
Before you pay, close the payment page and nothing is charged.

## Asking for a refund
Write to us from your account or the support page with the order number and the reason. We answer by email.

## We always return the money if
- you were charged twice for one order, for the extra payment
- you paid and we could not deliver the software or a working licence

## After a full refund
Downloads close and the licence cannot be activated on another computer. Money goes back to the card you used. Your bank decides how long that takes.

## Your legal rights
This policy does not reduce the rights you have under Sri Lankan consumer law.

## To be decided by the owner
- Number of days in which a refund can be asked for
- Which other reasons are accepted
- Who pays the card fees', body_si = '## මිලදී ගැනීමට පෙර
මෘදුකාංගයට අත්හදා බැලීමේ කාලයක් ඇත. මුලින්ම ඔබේම මුද්‍රණ යන්ත්‍රය සහ භාණ්ඩ සමඟ බලන්න.

## අවලංගු කිරීම
ගෙවීමට පෙර ගෙවීම් පිටුව වසන්න. මුදලක් අය නොවේ.

## මුදල් ආපසු ඉල්ලීම
ඔබේ ගිණුමෙන් හෝ සහාය පිටුවෙන් ඇණවුම් අංකය සහ හේතුව ලියා එවන්න. විද්‍යුත් තැපෑලෙන් පිළිතුරු දෙමු.

## සෑම විටම මුදල් ආපසු දෙන අවස්ථා
- එක් ඇණවුමකට දෙවරක් අය වුවහොත්, වැඩිපුර ගෙවීම
- ගෙවූ පසු මෘදුකාංගය හෝ ක්‍රියා කරන බලපත්‍රයක් ලබා දිය නොහැකි වුවහොත්

## සම්පූර්ණ ආපසු ගෙවීමකින් පසු
බාගත කිරීම් වැසේ. බලපත්‍රය වෙනත් පරිගණකයක සක්‍රිය කළ නොහැක. මුදල් ඔබ ගෙවූ කාඩ්පතට යයි. ගත වන කාලය ඔබේ බැංකුව තීරණය කරයි.

## ඔබේ නීතිමය අයිතිවාසිකම්
ශ්‍රී ලංකාවේ පාරිභෝගික නීතියෙන් ලැබෙන අයිතිවාසිකම් මෙයින් අඩු නොවේ.

## හිමිකරු තීරණය කළ යුතු දේ
- ඉල්ලීමක් කළ හැකි දින ගණන
- පිළිගන්නා වෙනත් හේතු
- කාඩ් ගාස්තු දරන්නේ කවුද', created_at = unixepoch() WHERE kind = 'refund' AND version = 'draft' AND approved_at IS NULL AND body_en = '';
UPDATE policy_versions SET body_en = 'This agreement is between you and Harsh Apex Digital Solutions.

## Your right to use it
You may use TILLVORA POS on the number of computers shown on your order, for your own business. The right has no end date for the versions your licence covers.

## Works offline
After activation the software does not need the internet and does not check in with us.

## You may not
- give, rent or sell the licence or activation code to others
- copy the software for other businesses
- change the software to avoid the licence

## Your data is yours
Your business data belongs to you. If a licence problem ever stops new invoices, you can still open, print, export and back up everything.

## Ending the licence
If you break this agreement we may refuse new activations and downloads. We cannot switch off a computer that is already activated and offline, and we do not try to.

## Limits
No software is free of faults. Keep backups and check important figures.

## To be decided by the owner
- Limit of liability
- Whether the licence can be transferred when a business is sold', body_si = 'මෙම ගිවිසුම ඔබ සහ Harsh Apex Digital Solutions අතර වේ.

## භාවිත කිරීමේ අයිතිය
ඇණවුමේ සඳහන් පරිගණක ගණනේ ඔබේම ව්‍යාපාරය සඳහා TILLVORA POS භාවිත කළ හැකිය. බලපත්‍රයට අයත් සංස්කරණ සඳහා මෙම අයිතියට අවසන් දිනයක් නැත.

## අන්තර්ජාලය නැතිව ක්‍රියා කරයි
සක්‍රිය කළ පසු අන්තර්ජාලය අවශ්‍ය නැත. මෘදුකාංගය අප හා සම්බන්ධ නොවේ.

## කළ නොහැකි දේ
- බලපත්‍රය හෝ කේතය වෙනත් අයට දීම, කුලියට දීම හෝ විකිණීම
- වෙනත් ව්‍යාපාර සඳහා පිටපත් කිරීම
- බලපත්‍රය මගහැරීමට මෘදුකාංගය වෙනස් කිරීම

## දත්ත ඔබේය
ඔබේ ව්‍යාපාරික දත්ත ඔබට අයත්ය. බලපත්‍ර ගැටලුවක් නිසා අලුත් බිල්පත් නතර වුවද, සියල්ල විවෘත කිරීමට, මුද්‍රණය කිරීමට, පිටතට ගැනීමට සහ උපස්ථ කිරීමට හැකිය.

## බලපත්‍රය අවසන් වීම
ගිවිසුම කඩ කළහොත් අලුත් සක්‍රිය කිරීම් සහ බාගත කිරීම් ප්‍රතික්ෂේප කළ හැකිය. දැනටමත් සක්‍රිය කර අන්තර්ජාලය නැතිව ඇති පරිගණකයක් දුරින් නතර කළ නොහැක. අපි එසේ කිරීමට උත්සාහ නොකරමු.

## සීමා
කිසිදු මෘදුකාංගයක් දෝෂ රහිත නොවේ. උපස්ථ තබා ගන්න. වැදගත් ගණන් පරීක්ෂා කරන්න.

## හිමිකරු තීරණය කළ යුතු දේ
- වගකීමේ සීමාව
- ව්‍යාපාරයක් විකුණන විට බලපත්‍රය මාරු කළ හැකිද', created_at = unixepoch() WHERE kind = 'license' AND version = 'draft' AND approved_at IS NULL AND body_en = '';
UPDATE policy_versions SET body_en = '## How you receive it
TILLVORA POS is delivered by download. Nothing is sent by post.

- When the payment is confirmed, your order page and account show the download and the activation code. This is normally automatic.
- We also send an email to the address on the order. If it does not arrive, check the spam folder, then sign in to your account.

## If the payment is still being checked
The order page says so. Do not pay again if your bank already shows the payment. Write to support with the order number.

## What you need
A 64-bit Windows 10 or 11 computer. The file is large, so use a good connection. You can download on one computer and carry the file on a USB drive.

## Downloading again
Sign in to your account and press Download.

## To be decided by the owner
- How soon we act if automatic delivery fails', body_si = '## ඔබට ලැබෙන ආකාරය
TILLVORA POS ලැබෙන්නේ බාගත කිරීමකින්. තැපෑලෙන් කිසිවක් එවන්නේ නැත.

- ගෙවීම තහවුරු වූ විට ඇණවුම් පිටුවේ සහ ගිණුමේ බාගත කිරීම සහ සක්‍රිය කිරීමේ කේතය පෙන්වයි. මෙය සාමාන්‍යයෙන් ස්වයංක්‍රීයයි.
- ඇණවුමේ සඳහන් ලිපිනයට විද්‍යුත් තැපෑලක්ද යවමු. නොලැබුණොත් spam ෆෝල්ඩරය බලා, ගිණුමට පිවිසෙන්න.

## ගෙවීම තවම පරීක්ෂා වෙමින් පවතී නම්
ඇණවුම් පිටුවේ එය පෙන්වයි. බැංකුවේ ගෙවීම පෙනේ නම් නැවත නොගෙවන්න. ඇණවුම් අංකය සමඟ සහාය අංශයට ලියන්න.

## අවශ්‍ය දේ
64-bit Windows 10 හෝ 11 පරිගණකයක්. ගොනුව විශාල නිසා හොඳ සම්බන්ධතාවයක් භාවිත කරන්න. එක් පරිගණකයක බාගත කර USB ධාවකයකින් ගෙන යා හැකිය.

## නැවත බාගත කිරීම
ගිණුමට පිවිස Download ඔබන්න.

## හිමිකරු තීරණය කළ යුතු දේ
- ස්වයංක්‍රීය බෙදාහැරීම අසාර්ථක වුවහොත් ක්‍රියා කරන කාලය', created_at = unixepoch() WHERE kind = 'delivery' AND version = 'draft' AND approved_at IS NULL AND body_en = '';
UPDATE policy_versions SET body_en = '## How to ask
Use the Support page or your account. Tell us what you were doing and what the screen said. Sinhala and English are both fine.

## What support covers
- Installing, activating and moving the licence
- Faults in the software
- Questions about how a function works

## What it does not cover
- Repairing computers, printers or networks
- Entering your products, accounting or tax advice
- Recovering data when there is no backup

## Keep safe
We never ask for your password, PIN, recovery key or card number.

## To be decided by the owner
- Support days and hours, and how soon we reply
- How long support is included with each package
- Price of paid help', body_si = '## විමසන ආකාරය
සහාය පිටුව හෝ ඔබේ ගිණුම භාවිත කරන්න. කරමින් සිටි දේ සහ තිරයේ පෙනුණු දේ ලියන්න. සිංහලෙන් හෝ ඉංග්‍රීසියෙන් ලිවිය හැකිය.

## සහායට අයත් දේ
- ස්ථාපනය, සක්‍රිය කිරීම සහ බලපත්‍රය මාරු කිරීම
- මෘදුකාංගයේ දෝෂ
- ක්‍රියාකාරකම් පිළිබඳ ප්‍රශ්න

## සහායට අයත් නොවන දේ
- පරිගණක, මුද්‍රණ යන්ත්‍ර හෝ ජාල අලුත්වැඩියා කිරීම
- භාණ්ඩ ඇතුළත් කිරීම, ගිණුම් හෝ බදු උපදෙස්
- උපස්ථයක් නැති විට දත්ත නැවත ලබා ගැනීම

## ආරක්ෂාව
ඔබේ මුරපදය, PIN එක, ප්‍රතිසාධන යතුර හෝ කාඩ් අංකය අපි කිසිදා ඉල්ලන්නේ නැත.

## හිමිකරු තීරණය කළ යුතු දේ
- සහාය දෙන දින සහ වේලාවන්, පිළිතුරු දෙන කාලය
- එක් එක් පැකේජයට සහාය ඇතුළත් කාලය
- ගෙවා ලබා ගන්නා සහායේ මිල', created_at = unixepoch() WHERE kind = 'support' AND version = 'draft' AND approved_at IS NULL AND body_en = '';
UPDATE policy_versions SET body_en = '## Updates are your choice
The software never updates itself. When a new version is ready, download it from your account and run it over the old one.

## Your data during an update
The installer keeps your shop''s data and makes a copy first. The software also makes a checked backup before it changes the database. Make your own backup too.

## Which updates are included
Your package page and account show the update period. After it ends, the version you have keeps working. A new major version, such as 2.0, may be a separate purchase.

## Staying on an old version
You may stay on it. We may ask you to update before we can fix a fault.

## To be decided by the owner
- Update period for each package
- How long old versions are supported', body_si = '## යාවත්කාලීන කිරීම ඔබේ තේරීමයි
මෘදුකාංගය ඉබේ යාවත්කාලීන නොවේ. අලුත් සංස්කරණයක් ඇති විට ගිණුමෙන් බාගත කර පැරණි එක මත ධාවනය කරන්න.

## යාවත්කාලීන කරන විට දත්ත
ස්ථාපකය ඔබේ කඩේ දත්ත තබාගෙන මුලින්ම පිටපතක් ගනී. දත්ත ගබඩාව වෙනස් කිරීමට පෙර මෘදුකාංගයද පරීක්ෂා කළ උපස්ථයක් ගනී. ඔබේම උපස්ථයක්ද ගන්න.

## ඇතුළත් යාවත්කාලීන කිරීම්
කාලය පැකේජ පිටුවේ සහ ගිණුමේ පෙන්වයි. එය අවසන් වූ පසුද ඔබ සතු සංස්කරණය ක්‍රියා කරයි. 2.0 වැනි ප්‍රධාන අලුත් සංස්කරණයක් වෙනම මිලදී ගැනීමට සිදු විය හැකිය.

## පැරණි සංස්කරණයේ සිටීම
එය කළ හැකිය. දෝෂයක් හැදීමට පෙර යාවත්කාලීන කරන ලෙස ඉල්ලිය හැකිය.

## හිමිකරු තීරණය කළ යුතු දේ
- එක් එක් පැකේජයේ යාවත්කාලීන කාලය
- පැරණි සංස්කරණවලට සහාය දෙන කාලය', created_at = unixepoch() WHERE kind = 'updates' AND version = 'draft' AND approved_at IS NULL AND body_en = '';
UPDATE policy_versions SET body_en = '## One licence, a set number of computers
Your order shows how many computers may be activated at the same time.

## Activating
- With internet: enter the code from your account.
- Without internet: save the request file, open it in your account on another device, and bring the licence file back.

You do this once. The licence is tied to that computer.

## Changing the computer
If a computer is replaced, lost or repaired, ask for a computer change in your account and say why. We check each request. When it is approved, you can activate the new computer.

## Installing Windows again
Restore your backup, then activate again. If the software sees a new computer, ask for a computer change.

## What we cannot do
We cannot switch off a computer that is offline. When you ask for a change, you confirm that you have stopped using the old one.

## To be decided by the owner
- How soon requests are answered
- How many changes a year are free', body_si = '## එක් බලපත්‍රයක්, නියමිත පරිගණක ගණනක්
එකවර සක්‍රිය කළ හැකි පරිගණක ගණන ඇණවුමේ පෙන්වයි.

## සක්‍රිය කිරීම
- අන්තර්ජාලය ඇත්නම්: ගිණුමේ කේතය ඇතුළත් කරන්න.
- අන්තර්ජාලය නැත්නම්: ඉල්ලීම් ගොනුව සුරැක, වෙනත් උපාංගයකින් ගිණුමේ විවෘත කර, බලපත්‍ර ගොනුව ආපසු ගෙනෙන්න.

මෙය කරන්නේ එක් වරයි. බලපත්‍රය එම පරිගණකයට බැඳේ.

## පරිගණකය මාරු කිරීම
පරිගණකයක් මාරු කළහොත්, නැති වුවහොත් හෝ අලුත්වැඩියා කළහොත් ගිණුමෙන් මාරුවක් ඉල්ලා හේතුව ලියන්න. සෑම ඉල්ලීමක්ම පරීක්ෂා කරමු. අනුමත වූ විට නව පරිගණකය සක්‍රිය කළ හැකිය.

## Windows නැවත ස්ථාපනය කිරීම
උපස්ථය ප්‍රතිසාධනය කර නැවත සක්‍රිය කරන්න. අලුත් පරිගණකයක් ලෙස පෙනුණොත් මාරුවක් ඉල්ලන්න.

## අපට කළ නොහැකි දේ
අන්තර්ජාලය නැති පරිගණකයක් දුරින් නතර කළ නොහැක. මාරුවක් ඉල්ලන විට පැරණි එක භාවිතය නතර කළ බව ඔබ තහවුරු කරයි.

## හිමිකරු තීරණය කළ යුතු දේ
- ඉල්ලීම්වලට පිළිතුරු දෙන කාලය
- වසරකට නොමිලේ කළ හැකි මාරු ගණන', created_at = unixepoch() WHERE kind = 'activation' AND version = 'draft' AND approved_at IS NULL AND body_en = '';
UPDATE policy_versions SET body_en = '## Your data, your computer
Your shop''s data is on your own computer. We have no copy and cannot restore it for you.

## What the software does
- It makes a backup once a day while it is open, and when you close it.
- It can put a second copy on a USB drive or another folder.
- It checks each backup after making it.

## What you should do
- Keep one copy away from the shop computer.
- Try a restore on another computer now and then.
- If you set a backup password, write it down. Nobody can open the backup without it.

## If the licence has a problem
Backup, restore and export keep working. A licence problem never deletes or locks your data.

## Limits
If the disk fails and there is no backup, the data may be lost for good.', body_si = '## ඔබේ දත්ත, ඔබේ පරිගණකය
කඩේ දත්ත ඔබේම පරිගණකයේ පවතී. අප සතුව පිටපතක් නැත. අපට එය නැවත ලබා දිය නොහැක.

## මෘදුකාංගය කරන දේ
- විවෘතව ඇති විට දිනකට වරක් සහ වසන විට උපස්ථයක් ගනී.
- USB ධාවකයකට හෝ වෙනත් ෆෝල්ඩරයකට දෙවන පිටපතක් දැමිය හැකිය.
- සෑම උපස්ථයක්ම ගත් පසු පරීක්ෂා කරයි.

## ඔබ කළ යුතු දේ
- එක් පිටපතක් කඩේ පරිගණකයෙන් ඈත්ව තබා ගන්න.
- ඉඳහිට වෙනත් පරිගණකයක ප්‍රතිසාධනය කර බලන්න.
- උපස්ථයට මුරපදයක් දැම්මොත් ලියා තබා ගන්න. එය නැතිව කිසිවෙකුට විවෘත කළ නොහැක.

## බලපත්‍ර ගැටලුවක් ඇති වුවහොත්
උපස්ථ, ප්‍රතිසාධනය සහ පිටතට ගැනීම දිගටම ක්‍රියා කරයි. බලපත්‍ර ගැටලුවක් නිසා දත්ත මැකෙන්නේ හෝ අගුළු වැටෙන්නේ නැත.

## සීමා
තැටිය කැඩී උපස්ථයක් නැත්නම් දත්ත සදහටම නැති විය හැකිය.', created_at = unixepoch() WHERE kind = 'backup' AND version = 'draft' AND approved_at IS NULL AND body_en = '';
