# DOMI CONNECT 2.0

Përditësim i projektit ekzistues. Nuk kërkon projekt të ri Supabase.

## Instalimi
1. Bëj backup të app.js, index.html dhe style.css në GitHub.
2. Nxirr ZIP-in dhe zëvendëso tre skedarët në rrënjën e repository ekzistues (jo brenda një dosjeje tjetër).
3. Commit changes. Prit publikimin e GitHub Pages dhe rifresko faqen në të dy pajisjet.
4. Provo fillimisht një skedar të vogël, pastaj 30 MB dhe një skedar 300–400 MB.

## Transferimi
- Kufiri i aplikacionit: 500 MiB (500 × 1024 × 1024 bajt).
- Skedarët deri në 25 MiB përdorin formatin e vjetër. Skedarët më të mëdhenj ruhen në pjesë 5 MiB dhe një manifest JSON, nën dosjen UUID të përdoruesit.
- Skedarët e mëdhenj shkarkohen dhe bashkohen në shfletues. Shtyp “Ruaj skedarin e plotë” kur të përfundojë.
- Mos mbyll ose rifresko faqen gjatë transferimit. Ka deri në tre riprovime për gabime të përkohshme, por jo vazhdim nga e njëjta pikë pas mbylljes së faqes.
- Shpejtësia dhe progresi përditësohen pas çdo pjese; progresi i skedarëve të vegjël përditësohet pas ngarkimit.
- Shkarkimi i skedarëve të mëdhenj kërkon memorie/hapësirë në shfletues; disa pajisje mobile mund të mos e përballojnë 500 MiB.
- Skedarët e vjetër mbeten të lexueshëm. Nuk janë ndryshuar URL-ja, çelësi publik, tabela dc_items apo bucket domi-files.

## Supabase
- Mbaj bucket-in privat dhe RLS aktiv. Rregullat ekzistuese duhet të lejojnë INSERT/SELECT dhe DELETE për objektet brenda dosjes së përdoruesit, përfshirë nënfolderët. Mos publiko bucket-in dhe mos vendos service_role key në frontend.
- Bucket duhet të pranojë application/octet-stream dhe application/json si dhe tipat ekzistues të skedarëve; për skedarët e vegjël ruaj kufirin e mëparshëm 25 MiB ose më lart.
- Plani Free ka kufi 50 MB për objekt dhe 1 GB hapësirë të përfshirë gjithsej. Skedarët e mëdhenj zënë hapësirën e tyre të plotë.
- Nuk ka funksion fshirjeje në ndërfaqen origjinale. Për pastrim manual, fshi të gjitha objektet e dosjes së atij skedari dc-v2-... nga Storage dhe regjistrin përkatës nga dc_items në dashboard-in e autorizuar. Mos fshi dosjet e skedarëve që do të mbash.
- Pas dështimit, aplikacioni përpiqet të pastrojë pjesët e ngarkuara. Nëse faqja mbyllet ose pastrimi dështon, mund të mbeten objekte të papërfunduara.
- Përdor transferimet vetëm në pajisje dhe rrjete ku ke autorizim; mos anashkalo politikat e kompanisë.

## Verifikimi
Kontroll sintakse Node.js dhe test lokal me Supabase të simuluar: skedar 400 MiB (80 pjesë + manifest), ribashkim në rendin e duhur, skedar i vogël në formatin e vjetër, refuzim mbi 500 MiB. Nuk është testuar kundër llogarisë së gjallë Supabase apo në Safari/iPhone.
