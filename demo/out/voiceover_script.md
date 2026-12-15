# Voice-over script

Total length 5:56. Pace about 145 words a minute: calm, friendly, like explaining to a colleague.
Each line starts at the time shown. Keep each line within its time so it does not run into the next.

| # | Starts | Max | Line |
|---|---|---|---|
| 01 | 0:00.5 | 18.3s | Hi, I'm Akshay. This is my build for Aerchain's assignment, Kill the Quote Spreadsheet. I'll show you one full flow, from writing an RFQ to an award decision you can defend. The AI reads and reasons, and the code does all the maths. |
| 02 | 0:19.8 | 17.9s | Meet Priya. She buys corrugated boxes for an appliance plant. One RFQ, thirty items, around four crore rupees a year. Five suppliers reply in five different formats, and today all of this ends up in an Excel sheet that nobody fully trusts. |
| 03 | 0:38.3 | 6.7s | So it starts with the RFQ. Priya just types what she needs, in simple words. |
| 04 | 0:45.1 | 8.4s | The co-pilot writes the line items with specs, the commercial terms, and a supplier questionnaire. All in one go. |
| 05 | 0:56.7 | 12.9s | Some questions are knockout. Fail them, and the supplier is out. The others carry points. All of this is fixed before any supplier sees it, and Priya can edit everything. |
| 06 | 1:09.7 | 6.7s | Before sending, a quick checklist catches anything that will make quotes hard to compare later. |
| 07 | 1:17.5 | 15.8s | Now the quotes come in, and every supplier sends it differently. One Excel, one PDF, a Word letter in dollars, a phone photo of a rate card, and one email that just says, same as last year. |
| 08 | 1:33.4 | 10.8s | The AI reads each one and pulls out the facts: every price with the exact line it came from, the terms, and the questionnaire answers. |
| 09 | 1:44.6 | 6.7s | But the AI does not do any maths here. All calculations are done by code. |
| 10 | 1:51.8 | 7.5s | This is what suppliers actually quoted. Some in rupees per piece, some in dollars, some per kilo. |
| 11 | 1:59.5 | 9.6s | The system brings everything to one basis: rupees per piece, without GST, delivered to the plant. Now it is apples to apples. |
| 12 | 2:09.4 | 14.2s | Click any price, and you see where it came from and how it was calculated. This one was quoted per kilo, so the box weight is an estimate, and it says so clearly. |
| 13 | 2:23.7 | 11.7s | Photos are read twice, separately. Here the number is blurred, so the system does not guess. It flags it and keeps it aside till the supplier confirms. |
| 14 | 2:35.8 | 10.8s | Everything that needs a human is in one list. A cancelled GST number, an expired certificate, a supplier who skipped the questionnaire, a blurred price. |
| 15 | 2:47.5 | 8.0s | Each item tells you if it blocks the award, and drafts the question to send to the supplier. |
| 16 | 2:55.5 | 6.3s | Supplier checks are right here also: registry checks, onboarding status and the questionnaire score. |
| 17 | 3:02.3 | 4.6s | Now the interesting part. Priya stops clicking and simply asks. |
| 18 | 3:07.1 | 5.5s | First question: what is the cheapest award, as per the RFQ's rules? |
| 19 | 3:14.7 | 10.4s | The AI does not calculate this on its own. It looks up the data, runs a fixed award engine, and then explains the result. |
| 20 | 3:25.2 | 7.5s | Who wins which items, how it compares with today's contract prices, and who is excluded, and why. |
| 21 | 3:32.9 | 10.4s | It also points out money left on the table. Like a supplier excluded only for an expired certificate, or free pads with five-ply orders. |
| 22 | 3:43.4 | 6.7s | Next, she asks how one price was calculated. The answer comes straight from the data. |
| 23 | 3:52.4 | 8.4s | What the supplier wrote, each conversion step, and whether a small change in the assumption could change the winner. |
| 24 | 4:00.9 | 9.6s | If that blurred number is seventy-one and not seventy-five, Kesarwadi wins this item. So Priya will confirm with the supplier before awarding. |
| 25 | 4:10.6 | 7.1s | One last question. What if no single supplier gets more than sixty percent of the business? |
| 26 | 4:20.4 | 7.5s | It costs almost nothing extra. So she makes that the award decision, and writes down her reason. |
| 27 | 4:29.9 | 9.6s | The numbers are calculated again on the server and saved with her reason. So whatever gets approved is exactly what she saw. |
| 28 | 4:40.1 | 9.6s | The award page works as the note for her manager: who gets what, savings versus current prices, and which rules were applied. |
| 29 | 4:49.8 | 9.2s | Conditions go along with it, like finishing supplier onboarding before the PO, plus a full record of every correction and clarification. |
| 30 | 4:59.7 | 4.2s | And she sends it for approval in one click. |
| 31 | 5:04.8 | 19.5s | Before trusting this with four crore rupees, I tested it properly, without spending money on AI calls. Fifty quotes across five formats, each messy in a different way: blurred and tilted phone photos, scanned PDFs, tables pasted as images, terms hidden in footers, prices in euros. |
| 32 | 5:25.3 | 17.9s | Every step is checked against an answer key. I also planted the kind of mistakes AI usually makes, to see if they get caught. 201 out of 205 were caught. The tests found eight real gaps, and all eight are fixed now. |
| 33 | 5:44.2 | 11.7s | So that's it. The AI reads and reasons, the code calculates, and the buyer decides. And every number can be traced back to its source. Thank you. |

## Full script (paste into ElevenLabs as one piece if you prefer)


Hi, I'm Akshay. This is my build for Aerchain's assignment, Kill the Quote Spreadsheet. I'll show you one full flow, from writing an RFQ to an award decision you can defend. The AI reads and reasons, and the code does all the maths. 
Meet Priya. She buys corrugated boxes for an appliance plant. One RFQ, thirty items, around four crore rupees a year. Five suppliers reply in five different formats, and today all of this ends up in an Excel sheet that nobody fully trusts. 
So it starts with the RFQ. Priya just types what she needs, in simple words. The co-pilot writes the line items with specs, the commercial terms, and a supplier questionnaire. All in one go. Some questions are knockout. Fail them, and the supplier is out. The others carry points. All of this is fixed before any supplier sees it, and Priya can edit everything. Before sending, a quick checklist catches anything that will make quotes hard to compare later. 
Now the quotes come in, and every supplier sends it differently. One Excel, one PDF, a Word letter in dollars, a phone photo of a rate card, and one email that just says, same as last year. The AI reads each one and pulls out the facts: every price with the exact line it came from, the terms, and the questionnaire answers. But the AI does not do any maths here. All calculations are done by code. 
This is what suppliers actually quoted. Some in rupees per piece, some in dollars, some per kilo. The system brings everything to one basis: rupees per piece, without GST, delivered to the plant. Now it is apples to apples. Click any price, and you see where it came from and how it was calculated. This one was quoted per kilo, so the box weight is an estimate, and it says so clearly. Photos are read twice, separately. Here the number is blurred, so the system does not guess. It flags it and keeps it aside till the supplier confirms. 
Everything that needs a human is in one list. A cancelled GST number, an expired certificate, a supplier who skipped the questionnaire, a blurred price. Each item tells you if it blocks the award, and drafts the question to send to the supplier. Supplier checks are right here also: registry checks, onboarding status and the questionnaire score. 
Now the interesting part. Priya stops clicking and simply asks. First question: what is the cheapest award, as per the RFQ's rules? The AI does not calculate this on its own. It looks up the data, runs a fixed award engine, and then explains the result. Who wins which items, how it compares with today's contract prices, and who is excluded, and why. It also points out money left on the table. Like a supplier excluded only for an expired certificate, or free pads with five-ply orders. Next, she asks how one price was calculated. The answer comes straight from the data. What the supplier wrote, each conversion step, and whether a small change in the assumption could change the winner. If that blurred number is seventy-one and not seventy-five, Kesarwadi wins this item. So Priya will confirm with the supplier before awarding. One last question. What if no single supplier gets more than sixty percent of the business? It costs almost nothing extra. So she makes that the award decision, and writes down her reason. The numbers are calculated again on the server and saved with her reason. So whatever gets approved is exactly what she saw. 
The award page works as the note for her manager: who gets what, savings versus current prices, and which rules were applied. Conditions go along with it, like finishing supplier onboarding before the PO, plus a full record of every correction and clarification. And she sends it for approval in one click. 
Before trusting this with four crore rupees, I tested it properly, without spending money on AI calls. Fifty quotes across five formats, each messy in a different way: blurred and tilted phone photos, scanned PDFs, tables pasted as images, terms hidden in footers, prices in euros. 
Every step is checked against an answer key. I also planted the kind of mistakes AI usually makes, to see if they get caught. 201 out of 205 were caught. The tests found eight real gaps, and all eight are fixed now. 
So that's it. The AI reads and reasons, the code calculates, and the buyer decides. And every number can be traced back to its source. Thank you. 
