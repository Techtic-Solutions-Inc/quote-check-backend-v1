# All Changes in the Last 2 Months (User-Friendly List)

Below is a full list of changes we made recently, in plain language. They are grouped by area.

---

## Quote analysis (Gemini / OpenAI and file processing)

1. **Transparency score – item-level percentage**  
   Transparency is now based on what share of items have issues (e.g. 2 issues on 10 items vs 2 issues on 2 items give different scores), not just the total number of issues.

2. **Estimated savings when unit price or quantity is missing**  
   If unit price or quantity (or labor rate/hours) is missing, we now show **0** for estimated savings and explain that we need those details, instead of showing a number we can’t trust.

3. **Better logging for transparency score**  
   We added clearer logging around how the transparency score is calculated so we can debug and improve it.

4. **Transparency score calculation improvements**  
   The way we compute the transparency score was refined (weights, item proportion, bonuses for no warranty/date issues).

5. **Warranty information**  
   We improved how we extract and use warranty information from quotes and how it affects transparency (e.g. missing or insufficient warranty).

6. **Date issues**  
   We fixed how we detect date-related issues in the quote so they are correctly included in transparency.

7. **Transparency issues handling**  
   We streamlined how transparency issues are passed and used between file processing and the Gemini/OpenAI services.

8. **Fairness score and “market price penalty”**  
   We improved how the fairness score is calculated and added a “market price penalty” when many items are far above or below market (e.g. 2× or 3×), so the score better reflects real pricing.

9. **Verdict labels**  
   We standardized the fairness verdict labels (e.g. “Fair Price”, “Slightly Overpriced”) so they are consistent everywhere.

10. **Labor vs line items**  
    We clarified and reinforced the rules so the system correctly tells labor items apart from regular line items (multiple updates to labor classification in Gemini).

11. **Fees and taxes**  
    We clarified how fees and taxes items are classified so they are not mixed up with labor or regular line items.

12. **Warranty in classification**  
    We added a clear rule so warranty-related text is not wrongly treated as labor or line items.

13. **Grand total and subtotals**  
    We now calculate grand total and subtotals from quantity × unit price (and labor equivalents) instead of only trusting the numbers written on the quote, so totals are more accurate.

14. **Grand total refinements**  
    We refined how grand total is calculated and how we handle mismatches between the quote’s total and our calculated total.

15. **Discount handling**  
    We normalized how discounts are applied in all financial calculations (Gemini, OpenAI, file processing) so they are consistent and correct.

16. **Positive market range and discounts**  
    We made sure market price ranges are always positive and improved how discounts are handled in the analysis.

17. **Missing unit prices and hourly rates**  
    We simplified and tightened the checks for missing unit prices and hourly rates so we only show savings when we have the data we need.

18. **Vendor market total**  
    We improved how we compute the “vendor market total” (the total value of the quote for comparison with market) so it’s more accurate.

19. **Savings potential**  
    We improved how we calculate and show savings potential in the analysis and in the PDF.

20. **Calculating missing line and labor values**  
    When two of the three values exist (e.g. quantity, unit price, total), we now calculate the missing one so the quote analysis is more complete.

21. **Vendor unit price comparison**  
    We adjusted how we compare the vendor’s unit price to the market so the comparison is consistent and fair.

22. **Fairness calculation parameters**  
    We improved readability of the fairness logic and adjusted the parameters used in the calculation.

23. **Error handling in Gemini**  
    When something goes wrong during quote analysis (e.g. API errors, timeouts), we now handle it more safely and show clearer messages.

24. **Market value warning and quote limit**  
    When the estimated market value is way off (e.g. more than 3× the quote total), we now flag it, don’t charge it against the user’s quote limit, and store a “market value warning” so we can review.

25. **New fields on processed quotes**  
    Processed quotes now store things like “market value warning”, “has missing unit prices”, and grand total mismatch details so we can show and debug them.

---

## PDF quote report

26. **Fairness score display**  
    We improved how the fairness score is shown in the PDF (e.g. two decimal places, colors, score circle size and opacity).

27. **Fairness score logic in PDF**  
    The PDF report now uses the same fairness logic as the backend so the score and verdict match.

28. **Price verdict in PDF**  
    We fixed how we decide and show “Above Market”, “Market Price”, “Below Market” per line/labor item in the PDF.

29. **Missing labor hours or quantity in PDF**  
    When labor hours or quantity are missing, we now use safe default values in the PDF so the report doesn’t break and we don’t show wrong numbers.

30. **Line and labor totals in PDF**  
    We added helpers to compute and show line item totals and labor totals correctly in the PDF.

31. **Transparency section in PDF**  
    We added a transparency checklist and improved how transparency issues are shown in the report.

32. **Savings potential in PDF**  
    We improved how estimated savings and savings potential are styled and displayed in the PDF.

33. **Currency alignment and formatting**  
    We aligned and formatted currency (e.g. right-align, consistent decimals) across the PDF.

34. **Layout and styling**  
    We adjusted padding, column widths, font size, and colors in the PDF for better readability.

35. **List and item formatting**  
    We simplified how line items and lists are formatted in the PDF.

36. **Color handling**  
    We centralized how we choose colors for scores and verdicts in the PDF so they are consistent.

37. **Fairness scale in PDF**  
    We integrated the “fairness scale” (the legend that explains score ranges) into the PDF and improved how we fetch and show it.

38. **Labor item validation in PDF**  
    We improved how we validate and display labor items in the PDF so missing or invalid data is handled safely.

---

## Invite bid and notifications

39. **Bid notification message**  
    We refined the message customers see when a new bid is submitted (email template and text).

40. **Bid notification links**  
    We updated the links in the “new bid” email so they point to the correct pages.

41. **Vendor frontend URL in emails**  
    We added support for the vendor-facing frontend URL in email notifications and invite-bid flows so links work for vendors.

42. **Customer and vendor details in invite bid**  
    We improved how we load and show customer and vendor details when sending invite-bid emails and in related APIs.

43. **Vendor invitation logic**  
    We improved the logic that decides which vendors get invited to a bid and how they are notified.

44. **Payment summary for vendor bids**  
    We added and improved the payment summary shown for vendor bids (pending and after submission).

45. **Comma usage in invite bid**  
    We standardized how we format lists and commas in invite-bid emails and messages.

46. **Notification link structure**  
    We fixed the structure of notification links used in the invite-bid flow.

47. **Bid approval notifications**  
    We added notifications when a bid is approved (e.g. admin and customer emails) and related behavior.

48. **Invoice and payment history for vendor bids**  
    We added the ability to retrieve invoice and payment history for vendor bids (e.g. for admin or support).

---

## Vendor registration and profile

49. **Business documents optional**  
    We made business documents optional during vendor registration so vendors can sign up even if they upload documents later.

50. **Vendor registration email**  
    We updated the email template sent when a vendor registers.

51. **Document and service category management**  
    We improved how document types and service categories are defined and used for vendor registration and profile (e.g. which documents are required, which categories exist).

52. **Vendor list and filtering**  
    We standardized parameters and improved how we filter and list vendors (e.g. search, filters, formatting).

---

## Quotes and dashboard (non-PDF)

53. **Pending quotes for regular users**  
    We fixed it so regular users don’t see pending quotes that they shouldn’t see; filtering was improved.

54. **Quote service and customer filtering**  
    We improved how we filter quotes by customer and how admin view works so data is correct for each role.

55. **Comma usage in quote-related code**  
    We standardized comma and number formatting in quote listing and related responses.

---

## Auth, emails, and frontend links

56. **Email verification and reset password links**  
    We updated the frontend URLs used in the email verification and reset password pages so they point to the right place.

57. **Mailer configuration**  
    We fixed the mailer to use the correct secure/non-secure transport settings.

---

## Other

58. **Puppeteer (PDF/OCR)**  
    We fixed the path to the Puppeteer/Chrome executable used for PDF generation and OCR so it works in your environment.

59. **File upload and URLs**  
    We set public read access for uploaded files where needed and fixed upload URL key naming and usage.

60. **Health check**  
    We updated the health check API response message.

61. **Admin seeder**  
    We updated the default admin email in the seed data.

62. **Notifications and role-based URLs**  
    We added role-based action URLs in the notification service so links in notifications work for the right user type.

63. **OpenAI in file processing**  
    We commented out or removed direct use of OpenAI in the file-processing module; Gemini is used as the default for quote analysis.

---

## Summary

- **Quote analysis (Gemini/file processing):** Transparency (item-level %, warranty, dates), fairness (market penalty, verdicts), labor/fees classification, grand total and subtotals, discounts, missing unit prices and savings, market value warning, error handling, and new stored fields.
- **PDF report:** Fairness display, price verdicts, totals, transparency section, savings display, layout, colors, fairness scale, and labor validation.
- **Invite bid:** Notifications, links, payment summary, vendor invitation logic, and bid approval.
- **Vendor:** Optional business documents, registration email, document/category management, and vendor list filtering.
- **Quotes:** Pending-quote visibility and customer/admin filtering.
- **Other:** Auth links, mailer, uploads, health check, Puppeteer, notifications, and OpenAI usage in file processing.

If you want more detail on any single item, we can expand that one next.
