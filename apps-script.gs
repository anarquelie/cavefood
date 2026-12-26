// Cashflow Manager backend, version 2
// Saves one row at a time and never erases the sheet.

function json(object) {
  return ContentService.createTextOutput(JSON.stringify(object)).setMimeType(ContentService.MimeType.JSON);
}

// One row as the app sees it: six columns, with the date as yyyy-MM-dd
function cleanRow(row, timeZone) {
  const cells = [];
  for (let i = 0; i < 6; i++) {
    const cell = row[i] === undefined || row[i] === null ? '' : row[i];
    cells.push(Object.prototype.toString.call(cell) === '[object Date]'
      ? Utilities.formatDate(cell, timeZone, 'yyyy-MM-dd')
      : cell);
  }
  return cells;
}

function readAll(sheet) {
  // Some sheets give no usable time zone, and formatDate then fails, so fall back
  const fromSheet = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const timeZone = (typeof fromSheet === 'string' && fromSheet)
    || Session.getScriptTimeZone() || 'Europe/Paris';
  return {
    success: true,
    version: 2,
    data: sheet.getDataRange().getValues().map(function (row) { return cleanRow(row, timeZone); })
  };
}

// Finds the row the app wants to change. It must still hold what the app last saw.
function findRow(sheet, rowNumber, before) {
  const rows = readAll(sheet).data;
  const wanted = JSON.stringify(before);
  if (rows[rowNumber - 1] && JSON.stringify(rows[rowNumber - 1]) === wanted) return rowNumber;
  
  // Rows may have moved, so look for the same content elsewhere
  for (let i = 0; i < rows.length; i++) {
    if (JSON.stringify(rows[i]) === wanted) return i + 1;
  }
  return -1;
}

function changeRows(sheet, data) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, error: 'The sheet is busy. Try again in a moment.' };
  }
  
  try {
    // If the same save arrives twice, only the first one counts
    const cache = CacheService.getScriptCache();
    const key = 'save-' + String(data.saveId || '');
    if (data.saveId && cache.get(key)) return readAll(sheet);
    
    if (data.action === 'append') {
      const rows = data.rows;
      if (!Array.isArray(rows) || rows.length === 0 || rows.some(function (r) { return !Array.isArray(r) || r.length !== 6; })) {
        return { success: false, error: 'Nothing to add.' };
      }
      const start = sheet.getLastRow() + 1;
      const missing = start + rows.length - 1 - sheet.getMaxRows();
      if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
      sheet.getRange(start, 1, rows.length, 6).setValues(rows);
    } else {
      const rowNumber = findRow(sheet, data.row, data.before);
      if (rowNumber === -1) {
        return { success: false, error: 'This transaction was changed somewhere else. Reload the page and try again.' };
      }
      if (data.action === 'update') {
        if (!Array.isArray(data.after) || data.after.length !== 6) return { success: false, error: 'Nothing to change.' };
        sheet.getRange(rowNumber, 1, 1, 6).setValues([data.after]);
      } else {
        sheet.deleteRow(rowNumber);
      }
    }
    
    SpreadsheetApp.flush();
    if (data.saveId) cache.put(key, '1', 21600);
    return readAll(sheet);
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const action = e.parameter.action;
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  
  if (action === 'read') {
    return json(readAll(sheet));
  }
  
  // NEW: Quick add expense from iOS Shortcut
  if (action === 'quickAdd') {
    try {
      const event = e.parameter.event || 'Unknown';
      const amount = parseFloat(e.parameter.amount) || 0;
      const category = e.parameter.category || '';
      const comment = e.parameter.comment || '';
      const date = e.parameter.date || new Date().toISOString().split('T')[0];
      const completed = e.parameter.completed !== 'false'; // Default to true
      
      // Add the new row
      sheet.appendRow([
        date,
        event,
        amount,
        category,
        completed ? 'TRUE' : 'FALSE',
        comment
      ]);
      
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: `Added: ${event} €${Math.abs(amount)}`,
        transaction: {
          date: date,
          event: event,
          amount: amount,
          category: category,
          completed: completed,
          comment: comment
        }
      })).setMimeType(ContentService.MimeType.JSON);
      
    } catch (error) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: error.toString()
      })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  
  // NEW: Get current balance
  if (action === 'getBalance') {
    try {
      const data = sheet.getDataRange().getValues();
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      let available = 0;
      let total = 0;
      
      // Arrays to store transactions
      let todayTransactions = [];
      let futureTransactions = [];
      
      // Skip header row
      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        const transDate = new Date(row[0]);
        transDate.setHours(0, 0, 0, 0);
        
        const amount = parseFloat(row[2]) || 0;
        const category = row[3] || '';
        const completed = row[4] === 'TRUE' || row[4] === true;
        const comment = row[5] || '';
        
        if (transDate <= today) {
          total += amount;
          if (completed) {
            available += amount;
          }
          todayTransactions.push({ date: transDate, amount, category, completed, comment });
        } else {
          futureTransactions.push({ date: transDate, amount, category, completed, comment });
        }
      }
      
      // Calculate "My Money" (Available + next month's DD)
      let myMoney = available;
      let availableNextMonth = available;
      
      // Find next Débit différé
      futureTransactions.sort((a, b) => a.date - b.date);
      const nextDD = futureTransactions.find(t => 
        t.comment && t.comment.toUpperCase().includes('DD')
      );
      
      if (nextDD) {
        const nextDDDate = nextDD.date;
        const nextMonth = nextDDDate.getMonth();
        const nextYear = nextDDDate.getFullYear();
        
        // Sum all DD transactions in that month
        let nextDebitAmount = 0;
        futureTransactions.forEach(t => {
          const tDate = t.date;
          if (t.comment && t.comment.toUpperCase().includes('DD') &&
              tDate.getMonth() === nextMonth && 
              tDate.getFullYear() === nextYear) {
            nextDebitAmount += t.amount;
          }
        });
        
        myMoney = available + nextDebitAmount;
        
        // Calculate available next month
        const currentMonth = today.getMonth();
        const currentYear = today.getFullYear();
        
        let thisMonthSalary = 0;
        futureTransactions.forEach(t => {
          const tDate = t.date;
          if (t.amount > 0 && 
              tDate.getMonth() === currentMonth && 
              tDate.getFullYear() === currentYear) {
            thisMonthSalary += t.amount;
          }
        });
        
        let nextMonthDD = 0;
        let nextMonthLiving = 0;
        let nextMonthServices = 0;
        
        futureTransactions.forEach(t => {
          const tDate = t.date;
          if (tDate.getMonth() === nextMonth && tDate.getFullYear() === nextYear) {
            if (t.comment && t.comment.toUpperCase().includes('DD')) {
              nextMonthDD += t.amount;
            } else if (t.category === 'Living') {
              nextMonthLiving += t.amount;
            } else if (t.category === 'Services') {
              nextMonthServices += t.amount;
            }
          }
        });
        
        availableNextMonth = available + thisMonthSalary + nextMonthDD + nextMonthLiving + nextMonthServices;
      }
      
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        balance: {
          myMoney: myMoney.toFixed(2),
          available: available.toFixed(2),
          availableNextMonth: availableNextMonth.toFixed(2),
          total: total.toFixed(2)
        }
      })).setMimeType(ContentService.MimeType.JSON);
      
    } catch (error) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: error.toString()
      })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  
  return ContentService.createTextOutput(JSON.stringify({
    success: false,
    error: 'Invalid action'
  })).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  
  try {
    const data = JSON.parse(e.postData.contents);
    
    if (data.action === 'append' || data.action === 'update' || data.action === 'delete') {
      return json(changeRows(sheet, data));
    }
    
    // The old app erased the whole sheet on every save. That is no longer allowed.
    if (data.action === 'write') {
      return json({ success: false, error: 'This version of the app is too old to save. Replace index.html.' });
    }
    
    // NEW: Handle iOS Shortcuts quick add
    if (data.action === 'addFromShortcut') {
      const amount = parseFloat(data.amount) || 0;
      const merchant = data.merchant || 'Purchase'; // Default if empty
      const category = data.category || ''; // Category (optional)
      const date = data.date || new Date().toISOString().split('T')[0];
      
      // Determine if expense or income based on sign
      // If amount is positive, make it negative (expense)
      const finalAmount = amount > 0 ? -Math.abs(amount) : amount;
      
      // Add the transaction
      sheet.appendRow([
        date,                    // Date
        merchant,                // Event
        finalAmount,             // Amount (negative for expense)
        category,                // Category (if provided)
        'TRUE',                  // Completed (always true for shortcuts)
        'Added via iOS Shortcut' // Comment
      ]);
      
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: `Added €${Math.abs(finalAmount).toFixed(2)} at ${merchant}`
      })).setMimeType(ContentService.MimeType.JSON);
    }
    
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: 'Invalid action'
    })).setMimeType(ContentService.MimeType.JSON);
    
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}
