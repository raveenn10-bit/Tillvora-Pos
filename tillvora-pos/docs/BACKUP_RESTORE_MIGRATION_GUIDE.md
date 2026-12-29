# Backup, restore and moving to a new computer

## What is saved
One `.tvbak` file holds the database, logo, templates and settings. Each file inside has a checksum, and a backup is read back and checked before it is reported as good.

## When it happens
Once a day while the program is open, when you close it, before a program update changes the database, and when you press **Back up now**. Choose a **folder or USB drive** for a second copy. Old automatic copies are removed after the number of days you set. Backups you made by hand are never removed.

A password is optional. **If you lose the password, nobody can open the backup.**

## Restore
1. Open **Backup** and press **Choose backup file**. You see the shop name and date first.
2. Enter your own password and press **Restore**.
3. Your current data is saved to a safety copy before anything is replaced. If a check fails, nothing changes.
4. Sign in with an account from the backup.

## Move to a new computer
1. Back up to a USB drive on the old computer.
2. Install TILLVORA POS on the new one, and choose to restore a backup on the first screen.
3. The licence does not move with the backup. Ask for **Change computer** in your account on the website.

## Where the data is
`C:\ProgramData\TillvoraPOS`. Uninstalling the program leaves it there. The database is encrypted (from version 1.3) and opens only on this Windows installation. A copied file is of no use elsewhere. Someone who can sign in to Windows on this computer could still reach it, so keep a Windows password.

## Protect the backups too
A backup must open on a new computer, so it does not use the key of the old one. Open **Backup**, then **Set backup password**. The backups already on this computer and all new ones then need it. Copies already on a USB drive are not changed.

**Write the password on paper.** Without it nobody can open the backups, not even us.

## Windows was installed again on the same computer
The old database file no longer opens. Rename the folder `C:\ProgramData\TillvoraPOS\Database`, start the program and restore your latest backup. This is why a backup on a USB drive matters.
