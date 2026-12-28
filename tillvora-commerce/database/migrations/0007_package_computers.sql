-- Professional now covers three computers. Only new orders are affected: every order line and licence already holds its own number.
UPDATE editions SET max_devices = 1, summary = 'All the core functions on one computer. You install it yourself with our guide and video.', summary_si = 'එක් පරිගණකයකට මූලික ක්‍රියාකාරකම් සියල්ල. අපේ උපදෙස් සහ වීඩියෝව බලා ඔබම ස්ථාපනය කරගන්න.',
  highlights_en = '1 Windows computer' || char(10) || 'Offline billing, by piece, weight or length' || char(10) || 'Stock, suppliers and purchases' || char(10) || 'Customers and credit sales' || char(10) || 'Reports, barcode labels, staff' || char(10) || 'Backup and restore' || char(10) || 'Guides to install it yourself',
  highlights_si = 'Windows පරිගණක 1' || char(10) || 'Offline බිල්පත්, ගණනට, බරට හෝ දිගට' || char(10) || 'තොග, සැපයුම්කරුවන්, මිලදී ගැනීම්' || char(10) || 'පාරිභෝගිකයන් සහ ණයට විකිණීම' || char(10) || 'වාර්තා, බාර්කෝඩ් ලේබල්, සේවකයන්' || char(10) || 'උපස්ථ සහ ප්‍රතිසාධනය' || char(10) || 'ඔබම ස්ථාපනය කරගන්න උපදෙස්' WHERE id = 'standard';
UPDATE editions SET max_devices = 3, summary = 'Everything in Standard on up to 3 computers, and we help you install it, set it up and learn it.', summary_si = 'Standard හි සියල්ල, පරිගණක 3ක් දක්වා. ස්ථාපනය, සැකසීම සහ පුහුණුව සඳහා අපේ සහාය.',
  highlights_en = 'Everything in Standard, on up to 3 computers' || char(10) || 'Remote installation help' || char(10) || 'Help importing your first products' || char(10) || 'Custom receipt design' || char(10) || 'Customisation for your business' || char(10) || 'Printer and scanner set-up help' || char(10) || 'Staff training' || char(10) || 'Priority technical support',
  highlights_si = 'Standard හි සියල්ල, පරිගණක 3ක් දක්වා' || char(10) || 'දුරස්ථව ස්ථාපනයට සහාය' || char(10) || 'මුල් භාණ්ඩ ලැයිස්තුව ඇතුළත් කිරීමට සහාය' || char(10) || 'ඔබටම හැදූ රිසිට්පත් මෝස්තරයක්' || char(10) || 'ඔබේ ව්‍යාපාරයට ගැළපෙන වෙනස්කම්' || char(10) || 'මුද්‍රණ සහ ස්කෑනර් යන්ත්‍ර සැකසීමට සහාය' || char(10) || 'සේවක පුහුණුව' || char(10) || 'ප්‍රමුඛ තාක්ෂණික සහාය' WHERE id = 'professional';
-- Drafts only. A policy the owner has approved is never changed here.
UPDATE policy_versions SET body_en = body_en || '

## What each package covers
- Standard: one payment, 1 Windows computer at a time.
- Professional: one payment, up to 3 Windows computers at a time, and the services listed on the Pricing page.

There is no monthly software fee. Each computer keeps its own stock, sales and customers. A licence for several computers does not join them, share stock between branches or keep data online.', body_si = body_si || '

## එක් එක් පැකේජයට ඇතුළත් දේ
- Standard: එක් ගෙවීමක්, එකවර Windows පරිගණක 1යි.
- Professional: එක් ගෙවීමක්, එකවර Windows පරිගණක 3ක් දක්වා, සහ මිල පිටුවේ ඇති සේවා.

මාසික මෘදුකාංග ගාස්තුවක් නැත. සෑම පරිගණකයක්ම තමන්ගේම තොග, විකුණුම් සහ පාරිභෝගිකයන් තබාගනී. පරිගණක කිහිපයක බලපත්‍රයක් ඒවා එකට සම්බන්ධ කරන්නේ, ශාඛා අතර තොග බෙදාගන්නේ හෝ දත්ත අන්තර්ජාලයේ තබන්නේ නැත.' WHERE kind IN ('terms', 'license') AND approved_at IS NULL AND instr(body_en, '## What each package covers') = 0;
UPDATE policy_versions SET body_en = body_en || '

## Number of computers
Standard can be active on 1 computer and Professional on up to 3. Our server refuses one more. To use a different computer, press Change computer in your account. When we approve it, the old computer''s place becomes free. Licences bought earlier keep the number they were sold with.', body_si = body_si || '

## පරිගණක ගණන
Standard පරිගණක 1කත්, Professional පරිගණක 3ක් දක්වාත් සක්‍රිය කළ හැකිය. ඊට වැඩි එකක් අපේ සේවාදායකය ප්‍රතික්ෂේප කරයි. වෙනත් පරිගණකයක් භාවිත කිරීමට ගිණුමේ Change computer ඔබන්න. අප අනුමත කළ විට පැරණි පරිගණකයේ ස්ථානය නිදහස් වේ. කලින් මිලදී ගත් බලපත්‍රවල විකුණූ විට තිබූ ගණන එලෙසම පවතී.' WHERE kind = 'activation' AND approved_at IS NULL AND instr(body_en, '## Number of computers') = 0;
UPDATE policy_versions SET body_en = body_en || '

## Services in Professional
We do these remotely: help with installing, importing your first products, setting up printers and scanners, and training your staff. We also design your receipt. Your questions are answered before Standard questions.

Customisation means changes to suit your business. Ask within 3 months of paying. We write down what will change and start when both of us agree. Work outside that is paid help.', body_si = body_si || '

## Professional හි සේවා
මේවා දුරස්ථව කරමු: ස්ථාපනයට, මුල් භාණ්ඩ ඇතුළත් කිරීමට, මුද්‍රණ සහ ස්කෑනර් යන්ත්‍ර සැකසීමට සහාය සහ සේවක පුහුණුව. ඔබේ රිසිට්පතේ මෝස්තරයත් සකසමු. ඔබේ ප්‍රශ්නවලට Standard ප්‍රශ්නවලට පෙර පිළිතුරු දෙමු.

වෙනස්කම් යනු ඔබේ ව්‍යාපාරයට ගැළපෙන සේ කරන වෙනස් කිරීම්. ගෙවා මාස 3ක් ඇතුළත ඉල්ලන්න. වෙනස් වන දේ ලියා, දෙපාර්ශ්වයම එකඟ වූ විට පටන් ගනිමු. ඊට පිටත වැඩ ගෙවා ලබා ගන්නා සහායයි.' WHERE kind = 'support' AND approved_at IS NULL AND instr(body_en, '## Services in Professional') = 0;
