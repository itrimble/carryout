<img src="static/icons/128.png" width="96" alt="Carryout icon: a smiling blue takeaway bag">

# Carryout

**Your Perplexity chats, to go.** A browser extension that saves a whole chat as PDF, image, HTML, Markdown, text, CSV or JSON, then checks that every question has its answer.

![A Perplexity chat with Carryout’s export panel open over it](store/1-to-go.png)

*Carryout 2.0.0 on a real Perplexity chat in Chrome, signed out, just after saving it. Captured 18 December 2026, cropped and arranged for the store.*

## Use it

**In Chrome:** open a chat on perplexity.ai, press **Export** at the bottom right and pick a format. **All my chats** saves everything Perplexity lists for your account as Markdown and HTML in one ZIP.

**In Comet:** Comet keeps extensions off Perplexity’s own pages. Choose **Export as Markdown** in the chat’s menu, click Carryout in the toolbar and drop the file in the bag.

![Perplexity’s own export menu in Comet, beside Carryout’s format list](store/5-comet-too.png)

*Left: Perplexity’s export menu in Comet. Right: the same chat after it was dropped in the bag, captured in Chrome. Both 18 December 2026.*

## It counts

Copying a long chat by hand, you find out what went missing later. Carryout checks each question for its answer and names the gaps. On perplexity.ai it also compares the total with Perplexity’s own count, when there is one.

![Two receipts: one complete, one with the answer to question 4 missing](store/3-every-answer.png)

*The same chat twice, with one answer taken out of the second file. Captured 18 December 2026.*

## Install from source

You need Node 20 or later, and Chrome 120 or later.

```bash
npm ci
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the `dist` folder.

`npm test` runs the extension in real Chrome against a stand-in for Perplexity. The tests need macOS, because they check the ZIPs with its own tools.

## Good to know

- Everything is made on your computer. See the [privacy policy](PRIVACY.md).
- Carryout uses the same web requests as Perplexity’s site. They are not a public API, so a change there can break exports until Carryout is updated.
- Independent project, not affiliated with Perplexity.

Code is [MIT](LICENSE). The display font, Bagel Fat One, is under the [SIL Open Font License](static/fonts/OFL.txt).
