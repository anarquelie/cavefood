// Cashflow Widget for iOS
// Install the "Scriptable" app from App Store
// Create a new script and paste this code
// Add a Scriptable widget to home screen and select this script

// ============================================
// CONFIGURATION - REPLACE WITH YOUR INFO
// ============================================
const SCRIPT_URL = "PASTE_YOUR_URL_HERE_ON_YOUR_PHONE_ONLY"; // Replace with your actual URL
// Example: "https://script.google.com/macros/s/AKfycbz.../exec"

// ============================================
// WIDGET CODE
// ============================================

// Detect widget size
const widgetFamily = config.widgetFamily || "small";

// The euro banknotes, with the same colours and patterns as the app.
// Each time the widget refreshes it takes another one.
const BANKNOTES = {
  5: { note: "#37424a", light: "#d6dadd" },
  10: { note: "#7e1a20", light: "#eed3d5" },
  20: { note: "#184174", light: "#cedbeb" },
  50: { note: "#643414", light: "#e9d6c9" },
  100: { note: "#0f4a36", light: "#b9e3cd" }
};
const NEGATIVE = "#ffa396"; // money below zero, as in the app

function pickBanknote() {
  const key = "cashflow-banknote";
  const last = Keychain.contains(key) ? Keychain.get(key) : null;
  const choices = Object.keys(BANKNOTES).filter(note => note !== last);
  const note = choices[Math.floor(Math.random() * choices.length)];
  Keychain.set(key, note);
  return note;
}

// Fine engraved lines: each pattern is a list of lines, each line a list of points
function ring(steps, radius) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = i / steps * 2 * Math.PI, r = radius(a);
    return [r * Math.cos(a), r * Math.sin(a)];
  });
}
const PATTERNS = {
  // €5: a band of small loops
  5: () => Array.from({ length: 10 }, (_, k) => Array.from({ length: 1201 }, (_, i) => {
    const t = i / 1200 * 2 * Math.PI + k * 0.03, loop = 18 + 2.6 * k;
    return [150 * Math.cos(t) + loop * Math.cos(15 * t), 150 * Math.sin(t) + loop * Math.sin(15 * t)];
  })),
  // €10: waves crossing at regular knots, like a woven ribbon
  10: () => Array.from({ length: 13 }, (_, k) =>
    ring(480, a => 155 + 40 * (k / 6 - 1) * Math.sin(14 * a))),
  // €20: rings of pointed arches
  20: () => Array.from({ length: 14 }, (_, k) =>
    ring(360, a => 104 + 5 * k + 38 * Math.abs(Math.cos(6 * a + k * 0.07)) * (1 - k / 24))),
  // €50: two sets of spirals crossing, like a sunflower
  50: () => Array.from({ length: 64 }, (_, k) => {
    const turn = k < 32 ? 1.6 : -1.6, start = (k % 32) / 32 * 2 * Math.PI;
    return Array.from({ length: 41 }, (_, i) => {
      const r = 112 + 88 * i / 40, a = start + turn * Math.log(r / 112);
      return [r * Math.cos(a), r * Math.sin(a)];
    });
  }),
  // €100: the original wavy rosette
  100: () => Array.from({ length: 16 }, (_, k) =>
    ring(240, a => 118 + 4.2 * k + 34 * Math.sin(9 * a + k * 0.2) * (1 - k / 22)))
};

// The background: the note's colour with its pattern in the top-right corner, as in the app
function banknoteBackground(note) {
  const sizes = { small: [170, 170], medium: [364, 170], large: [364, 382] };
  const [width, height] = sizes[widgetFamily] || sizes.small;
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.opaque = true;
  ctx.respectScreenScale = true;
  ctx.setFillColor(new Color(BANKNOTES[note].note));
  ctx.fillRect(new Rect(0, 0, width, height));
  const scale = 0.5, centerX = width - 40, centerY = 65;
  ctx.setStrokeColor(new Color(BANKNOTES[note].light, 0.3));
  ctx.setLineWidth(0.5);
  for (const points of PATTERNS[note]()) {
    const path = new Path();
    points.forEach(([x, y], i) => {
      const point = new Point(centerX + x * scale, centerY + y * scale);
      if (i === 0) path.move(point); else path.addLine(point);
    });
    ctx.addPath(path);
    ctx.strokePath();
  }
  return ctx.getImage();
}

// Amounts as in the app: −€158.44
function euro(amount) {
  return `${amount < 0 ? "−" : ""}€${Math.abs(amount).toFixed(2)}`;
}

const banknote = pickBanknote();

// Create widget
let widget = new ListWidget();
widget.backgroundColor = new Color(BANKNOTES[banknote].note);
widget.backgroundImage = banknoteBackground(banknote);

// More room around the edges, so nothing sits too close to the border
const margin = widgetFamily === "large" ? 24 : 20;
widget.setPadding(margin, margin, margin, margin);

// Text colours on the banknote: white figures, light labels
const primaryColor = Color.white();
const secondaryColor = new Color(BANKNOTES[banknote].light);
const brandColor = new Color(BANKNOTES[banknote].light, 0.7);
const negativeColor = new Color(NEGATIVE);
const amountColor = amount => amount < 0 ? negativeColor : primaryColor;

try {
  // Fetch balance data
  let url = `${SCRIPT_URL}?action=getBalance`;
  let req = new Request(url);
  let response = await req.loadJSON();
  
  if (response.success) {
    let myMoney = parseFloat(response.balance.myMoney);
    let available = parseFloat(response.balance.available);
    let availableNextMonth = parseFloat(response.balance.availableNextMonth);
    
    if (widgetFamily === "small") {
      // SMALL WIDGET - Clean minimal design
      
      let myMoneyLabel = widget.addText("My money");
      myMoneyLabel.font = Font.systemFont(11);
      myMoneyLabel.textColor = secondaryColor;
      
      widget.addSpacer(2);
      
      let myMoneyValue = widget.addText(euro(myMoney));
      myMoneyValue.font = Font.boldSystemFont(24);
      myMoneyValue.textColor = amountColor(myMoney);
      myMoneyValue.minimumScaleFactor = 0.6;
      
      widget.addSpacer(12);
      
      let availableLabel = widget.addText("Available");
      availableLabel.font = Font.systemFont(10);
      availableLabel.textColor = secondaryColor;
      
      widget.addSpacer(2);
      
      let availableValue = widget.addText(euro(available));
      availableValue.font = Font.semiboldSystemFont(14);
      availableValue.textColor = amountColor(available);
      
      widget.addSpacer();
      
      // Bottom row: time on left, the note on right
      let bottomRow = widget.addStack();
      bottomRow.layoutHorizontally();
      
      let now = new Date();
      let timeStr = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
      let updated = bottomRow.addText(timeStr);
      updated.font = Font.systemFont(8);
      updated.textColor = brandColor;
      
      bottomRow.addSpacer();
      
      let branding = bottomRow.addText(`cashflow · €${banknote}`);
      branding.font = Font.systemFont(8);
      branding.textColor = brandColor;
      
    } else if (widgetFamily === "medium") {
      // MEDIUM WIDGET - Show all three balances in a row
      let title = widget.addText("Cashflow");
      title.font = Font.boldSystemFont(14);
      title.textColor = primaryColor;
      
      widget.addSpacer(12);
      
      // My Money
      let myMoneyLabel = widget.addText("My money");
      myMoneyLabel.font = Font.systemFont(10);
      myMoneyLabel.textColor = secondaryColor;
      
      let myMoneyValue = widget.addText(euro(myMoney));
      myMoneyValue.font = Font.boldSystemFont(20);
      myMoneyValue.textColor = amountColor(myMoney);
      
      widget.addSpacer(8);
      
      // Two columns for Available and Next Month
      let row = widget.addStack();
      row.layoutHorizontally();
      row.spacing = 16;
      
      // Left column - Available
      let leftCol = row.addStack();
      leftCol.layoutVertically();
      
      let availableLabel = leftCol.addText("Available");
      availableLabel.font = Font.systemFont(9);
      availableLabel.textColor = secondaryColor;
      
      leftCol.addSpacer(2);
      
      let availableValue = leftCol.addText(euro(available));
      availableValue.font = Font.semiboldSystemFont(13);
      availableValue.textColor = amountColor(available);
      
      row.addSpacer();
      
      // Right column - Next Month
      let rightCol = row.addStack();
      rightCol.layoutVertically();
      
      let nextLabel = rightCol.addText("Next month");
      nextLabel.font = Font.systemFont(9);
      nextLabel.textColor = secondaryColor;
      
      rightCol.addSpacer(2);
      
      let nextValue = rightCol.addText(euro(availableNextMonth));
      nextValue.font = Font.semiboldSystemFont(13);
      nextValue.textColor = amountColor(availableNextMonth);
      
      widget.addSpacer();
      
      // Bottom row
      let bottomRow = widget.addStack();
      bottomRow.layoutHorizontally();
      
      let now = new Date();
      let timeStr = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
      let updated = bottomRow.addText(`Updated: ${timeStr}`);
      updated.font = Font.systemFont(8);
      updated.textColor = brandColor;
      
      bottomRow.addSpacer();
      
      let branding = bottomRow.addText(`cashflow · €${banknote}`);
      branding.font = Font.systemFont(8);
      branding.textColor = brandColor;
      
    } else {
      // LARGE WIDGET - Show all three balances vertically with more detail
      let title = widget.addText("Cashflow");
      title.font = Font.boldSystemFont(16);
      title.textColor = primaryColor;
      
      widget.addSpacer(16);
      
      // My Money
      let myMoneyLabel = widget.addText("My money");
      myMoneyLabel.font = Font.systemFont(11);
      myMoneyLabel.textColor = secondaryColor;
      
      let myMoneyValue = widget.addText(euro(myMoney));
      myMoneyValue.font = Font.boldSystemFont(28);
      myMoneyValue.textColor = amountColor(myMoney);
      
      widget.addSpacer(16);
      
      // Available in account
      let availableLabel = widget.addText("Available in account");
      availableLabel.font = Font.systemFont(11);
      availableLabel.textColor = secondaryColor;
      
      let availableValue = widget.addText(euro(available));
      availableValue.font = Font.semiboldSystemFont(18);
      availableValue.textColor = amountColor(available);
      
      widget.addSpacer(16);
      
      // Available next month
      let nextMonthLabel = widget.addText("Available next month");
      nextMonthLabel.font = Font.systemFont(11);
      nextMonthLabel.textColor = secondaryColor;
      
      let nextMonthValue = widget.addText(euro(availableNextMonth));
      nextMonthValue.font = Font.semiboldSystemFont(18);
      nextMonthValue.textColor = amountColor(availableNextMonth);
      
      widget.addSpacer();
      
      // Bottom row
      let bottomRow = widget.addStack();
      bottomRow.layoutHorizontally();
      
      let now = new Date();
      let timeStr = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
      let updated = bottomRow.addText(`Updated: ${timeStr}`);
      updated.font = Font.systemFont(9);
      updated.textColor = brandColor;
      
      bottomRow.addSpacer();
      
      let branding = bottomRow.addText(`cashflow · €${banknote}`);
      branding.font = Font.systemFont(9);
      branding.textColor = brandColor;
    }
    
  } else {
    // Error state
    let errorText = widget.addText("⚠️ Failed to load");
    errorText.font = Font.systemFont(14);
    errorText.textColor = primaryColor;
  }
  
} catch (error) {
  // Error state
  let errorText = widget.addText("⚠️ Connection error");
  errorText.font = Font.systemFont(14);
  errorText.textColor = primaryColor;
  
  widget.addSpacer(4);
  
  let errorDetail = widget.addText(error.toString());
  errorDetail.font = Font.systemFont(10);
  errorDetail.textColor = secondaryColor;
}

// Widget tap action - run this script to show form
// When you create this script in Scriptable, name it exactly: "Cashflow Quick Add"
// Then tap the widget to run it
const scriptName = "Cashflow Quick Add";
widget.url = `scriptable:///run/${scriptName}`;

async function showQuickTransactionForm() {
  // Amount (required)
  let alert = new Alert();
  alert.title = "Add Transaction";
  alert.message = "Enter amount";
  alert.addTextField("Amount", "", "50.00");
  alert.addAction("Next");
  alert.addCancelAction("Cancel");
  let amountResult = await alert.presentAlert();
  
  if (amountResult === -1) return; // Cancelled
  
  let amount = alert.textFieldValue(0);
  if (!amount || parseFloat(amount) === 0) {
    alert = new Alert();
    alert.title = "Error";
    alert.message = "Amount is required";
    alert.addAction("OK");
    await alert.presentAlert();
    return;
  }
  
  // Transaction name (optional)
  alert = new Alert();
  alert.title = "Add Transaction";
  alert.message = "Transaction name (optional)";
  alert.addTextField("Name", "", "Purchase");
  alert.addAction("Next");
  alert.addCancelAction("Skip");
  let nameResult = await alert.presentAlert();
  
  let transactionName = nameResult === -1 ? "Purchase" : alert.textFieldValue(0);
  
  // Submit to Google Apps Script (no category - auto-detect)
  await submitTransaction(amount, transactionName, "");
}

async function submitTransaction(amount, name, category) {
  try {
    const today = new Date().toISOString().split('T')[0];
    
    const body = {
      action: "addFromShortcut",
      amount: parseFloat(amount),
      merchant: name,
      date: today,
      category: category
    };
    
    let req = new Request(SCRIPT_URL);
    req.method = "POST";
    req.headers = {
      "Content-Type": "application/json"
    };
    req.body = JSON.stringify(body);
    
    let response = await req.loadJSON();
    
    if (response.success) {
      // Show success
      let alert = new Alert();
      alert.title = "✅ Saved";
      alert.message = `€${amount} - ${name}`;
      alert.addAction("OK");
      await alert.presentAlert();
    } else {
      throw new Error(response.error || "Failed to save");
    }
  } catch (error) {
    let alert = new Alert();
    alert.title = "❌ Error";
    alert.message = error.toString();
    alert.addAction("OK");
    await alert.presentAlert();
  }
}

// Display widget
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  // Running in app - show the quick transaction form
  await showQuickTransactionForm();
  Script.complete();
  return;
}

Script.complete();