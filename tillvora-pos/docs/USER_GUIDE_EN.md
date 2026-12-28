# TILLVORA POS user guide

## Install the program
1. Sign in to your account on the website and download **TILLVORA-POS-Setup.exe**.
2. Double-click it, press **Yes** and follow the steps.
3. Open **TillvoraPOS** from the Start menu.

If Windows says it does not know the publisher, go on only if you downloaded the file from your own account: press **More info**, then **Run anyway**.

## Set up the shop
![Choosing the kind of shop](setup)

1. Open the program. Choose **Next**, then the kind of shop.
2. Enter the store name, address and invoice prefix.
3. Create the administrator: name, password and a 4 to 6 digit PIN.
4. Write down the recovery key. It is shown once, and it is the only way in if you forget the password.

A new shop is empty. Every total shows zero until you sell something.

## Add products
![The form for a new product](product-new)

Open **Products & stock**, then **Add product**. Choose the unit you count stock in (kg, L, m, pcs), then enter the retail price, cost price and opening stock. Scan the barcode into the barcode box. To add many products, import a CSV or Excel file; you see problems row by row before anything is saved.

## Bill a customer
![A bill with five items](billing)

1. Scan the item, or type part of its name and press **Enter**.
2. To sell by weight or length, change the unit and quantity on the line. 250 g of rice at 240.00 a kilo comes to 60.00.
3. Press **F8** and type the cash received. The change is shown.
4. Press **F9** to save and print.

To split a bill, enter part in cash and the rest in card, QR, bank or credit. Card and QR are records only: take the payment on your bank's machine first.

**Hold** a bill with F4 and bring it back with F5. Held bills survive a restart.

## Customer credit
1. Open **Customers**, then **Add customer**. Enter the name and the credit limit.
2. While billing, press **F6** and choose the customer. Scan the items, press **Credit**, then **F9**.
3. When they pay, open **Customers**, choose the name and press **Receive payment**. **Statement** prints everything they took and paid.

![A customer account with a charge and a payment](ledger)

## Goods from a supplier
Open **Purchases**, then **Receive goods**. Choose the supplier, find the product, and enter the quantity and cost price. When you save, the stock goes up and the amount you owe is recorded.

![Goods received](purchases)

## Manager approval
Some actions ask for a manager's PIN: a discount above the cashier's limit, selling over a customer's credit limit, returns and corrections. Each approval works once and is recorded with the manager's name. A credit limit of 0 means every credit sale needs approval.

## Returns and corrections
Open **Invoices** and find the bill.
- **Return**: choose the items that came back. Stock and refund are worked out from the original price.
- **Void** or **correct**: same day only. The first bill is kept, and the change is recorded beside it. After that day, use a return.

## End of the day
Open **Shift & cash**, count the notes and close the shift. The screen shows the difference from the expected amount. Then make a backup.

## Reports
![The profit report](report)

Choose the dates. Sales, cost and profit come from saved bills and returns. A day runs from midnight to midnight, Sri Lanka time. You can export to a file or print.

## Backup
The program makes a copy every day and when you close it. In **Backup** you can choose a USB drive and press **Back up now**. Keep one copy away from the shop. To bring a copy back, press **Choose backup file**.

![The backup page](backup)

## Licence
![The licence page](licence)

You can try everything for 14 days. After that, new invoices stop until you activate. Your records, printing, reports, exports and backups keep working.

**With internet:** in **Settings**, **Licence**, enter the activation code from your account.
**Without internet:** save the request file, open it in your account on a phone or another computer, bring the licence file back and choose **Open licence file**.

After activation the program never needs the internet.
