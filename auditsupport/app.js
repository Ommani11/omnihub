(() => {
  'use strict';

  const STORAGE_KEY = 'omnihub_auditsupport_v1';
  const KAHOOT_Q_LIMIT = 120;
  const KAHOOT_OPT_LIMIT = 75;
  const KAHOOT_TIMES = [5, 10, 20, 30, 60, 90, 120, 240];

  const SAMPLE_TSV = [
    'Worksheet Name\tAudit Area\tOriginal Comment\tCode\tCorrect action\tUnified Description',
    'Calvin Straiton\tCD - Dates\tCD must be signed before CDD\tOBS\tDemands & Need must be established first.\tCD and CDD Signature Sequence',
    'Ben McIntosh\tCD - Dates\tCD Signed 19:55 after CDD, Check iSD workflow\tOBS\tDemands & Need must be established first.\tCD and CDD Signature Sequence',
    'Rory Stanger\tCD - Dates\tCD signed the day after CDD. CD should be signed at the same time or before.\tOBS\tDemands & Need must be established first.\tCD and CDD Signature Sequence',
    'Lewis Paton\tFinance Proposal Date/Time\tFinance proposed before CDD signed by customer (and before the file was created)\tRKE\tDemands & Need must be established first.\tCD and CDD Signature Sequence',
    'Gareth Duff\tInvoice & FA amounts match\tV1 Invoice was To the customer. V2 (corrected copy) was never signed. But marked as manually so.\tRKE\tFinal invoice must always be signed by both parties\tCorrected Invoice Signature Status',
    'Rory Stanger\tInvoice & FA amounts match\tBalance mismatch £3000 negative equity loan\tOBS\tNotes should state use of Negative Equity Loan\tFinance Balance Mismatch',
    'Gareth Duff\tInvoice & FA amounts match\tInvoice finance balance does not match finance documents £23082\tOBS\tNotes should state use of Negative Equity Loan\tFinance Balance Mismatch',
    'Lewis Paton\tInvoice & FA amounts match\tInvoice finance due (£36828.82) does not match Finance Documents due to negative equity top up loan\tOBS\tNotes should state use of Negative Equity Loan\tFinance Balance Mismatch',
    'Ben McIntosh\tCD - Finance \tCustomer has stated they do not want the option of a GMFV. Chosen funding method selected is PCP. Chosen method is actually HP\tRKE\tCustomer demands and needs must be consistent with choices\tFunding Method Selection Mismatch'
  ].join('\n');

  const OPENING_QUESTIONS = [
    {
      id: 'OQ1',
      question: "When you're walking a customer through a typical deal from initial qualification to handover, which parts of the compliance process feel straightforward, and where does it start to feel clunky or time-consuming?",
      purpose: 'Establishes psychological safety by validating what already works well before inviting honest feedback on friction points in the workflow.'
    },
    {
      id: 'OQ2',
      question: 'Looking at how we use iStoreDocs and our daily handover checks right now, is there anything in the system, templates, or lender handoffs that gets in the way of getting files right first time?',
      purpose: 'Surfaces practical system, admin, or third-party bottlenecks (such as password-locked lender PDFs, supplementary invoice delays, or scanner access) without putting the individual on the defensive.'
    },
    {
      id: 'OQ3',
      question: 'When a deal changes mid-flow, like a switch in funding method, delivery date, or ancillary choices, what usually makes it hardest to keep every document aligned?',
      purpose: 'Pinpoints root causes behind cross-document discrepancies and helps identify whether the team needs clearer prompts, tighter Admin/Supervisor handoffs, or quick-reference guides.'
    },
    {
      id: 'OQ4',
      question: 'If you hit a grey area on a deal, such as third-party finance, a vulnerable customer barrier, or an eligibility check, how confident do you feel about what to do next and who to ask?',
      purpose: 'Tests process clarity and encourages early escalation or file-note dialogue rather than guessing under time pressure.'
    },
    {
      id: 'OQ5',
      question: 'What is one change, tool, or bit of support from Supervision or Compliance that would make hitting our standards easier on a busy weekend?',
      purpose: 'Shifts the conversation into active collaboration, giving the team member ownership over practical improvements and boosting buy-in for the corrective actions that follow.'
    }
  ];

  const STOP_WORDS = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'been', 'were',
    'was', 'are', 'but', 'not', 'must', 'should', 'all', 'any', 'into', 'onto',
    'only', 'when', 'where', 'what', 'which', 'their', 'there', 'they', 'has',
    'had', 'does', 'did', 'can', 'will', 'may', 'being', 'both', 'each', 'also',
    'very', 'just', 'than', 'then', 'about', 'after', 'before', 'between', 'due'
  ]);

  let questionBank = null;
  let questionMap = new Map();
  let uploadedWorkbook = null;
  let toastTimer = null;

  function todayISO() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function createDefaultState() {
    return {
      meta: {
        branch: '',
        auditDate: todayISO(),
        auditor: ''
      },
      supervisors: [
        { id: 'sup-1', name: 'Sales Manager', title: 'Supervisor' }
      ],
      rawInput: '',
      findings: [],
      responses: {},
      openingResponses: {},
      activeView: 'import',
      activePersonKey: null,
      hideAnswers: false,
      kahoot: {
        showAnswers: true,
        items: []
      },
      report: {
        outcome: '',
        filesChecked: ''
      }
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      return {
        ...def,
        ...parsed,
        meta: { ...def.meta, ...(parsed.meta || {}) },
        supervisors: Array.isArray(parsed.supervisors) && parsed.supervisors.length
          ? parsed.supervisors
          : def.supervisors,
        findings: Array.isArray(parsed.findings) ? parsed.findings : [],
        responses: parsed.responses && typeof parsed.responses === 'object' ? parsed.responses : {},
        openingResponses: parsed.openingResponses && typeof parsed.openingResponses === 'object' ? parsed.openingResponses : {},
        kahoot: {
          showAnswers: parsed.kahoot?.showAnswers !== false,
          items: Array.isArray(parsed.kahoot?.items) ? parsed.kahoot.items : []
        },
        report: { ...def.report, ...(parsed.report || {}) }
      };
    } catch {
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Could not persist state to localStorage:', err);
    }
  }

  // =========================================================================
  // UTILITIES
  // =========================================================================
  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  function codeBadgeClass(code) {
    const c = String(code || '').trim().toUpperCase();
    if (c === 'RKE') return 'code-rke';
    if (c === 'RB') return 'code-rb';
    if (c === 'OBS') return 'code-obs';
    if (c === 'TCF') return 'code-tcf';
    return 'code-other';
  }

  function formatDateDisplay(iso) {
    if (!iso) return 'Not set';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function sanitizeFilename(name) {
    return String(name || 'audit-support')
      .replace(/[^a-z0-9\-_ ]+/gi, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 80) || 'audit-support';
  }

  function getRkeCount() {
    return getIncludedFindings().filter((f) => f.code === 'RKE').length;
  }

  function getTcfRbCount() {
    return getIncludedFindings().filter((f) => f.code === 'TCF' || f.code === 'RB').length;
  }

  function outcomeMeta(outcome) {
    switch (outcome) {
      case 'A': return { text: 'A — PASS', cls: 'green' };
      case 'B': return { text: 'B — PASS', cls: 'green' };
      case 'C': return { text: 'C — AMBER PASS', cls: 'amber' };
      case 'D': return { text: 'D — FAIL', cls: 'red' };
      default: return { text: 'Outcome not set', cls: 'muted' };
    }
  }

  function generateReportHtml() {
    const outcome = state.report?.outcome || '';
    const files = state.report?.filesChecked || '—';
    const rke = getRkeCount();
    const tcfRb = getTcfRbCount();
    const branch = state.meta.branch || 'the branch';
    const date = formatDateDisplay(state.meta.auditDate);
    const auditor = state.meta.auditor || 'the auditor';
    const meta = outcomeMeta(outcome);
    const failCallout = outcome === 'D'
      ? `<p><strong>Next steps for a fail:</strong> A meeting at Head Office will be scheduled at the earliest opportunity. At that meeting the branch will present the findings and the remedial actions they will take in response to the failure.</p>`
      : '';
    return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>Branch Audit Report – ${escHtml(branch)}</title>
<style>
  body{font-family:Arial,sans-serif;line-height:1.5;color:#132238}
  .banner{padding:18px;border-radius:8px;margin-bottom:16px;font-size:22px;font-weight:bold;text-align:center;letter-spacing:0.04em}
  .banner.green{background:#ecfdf3;color:#15803d;border:1px solid #86efac}
  .banner.amber{background:#fffbeb;color:#b45309;border:1px solid #fcd34d}
  .banner.red{background:#fef2f2;color:#b91c1c;border:1px solid #fca5a5}
  .tiles{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}
  .tile{flex:1;min-width:140px;background:#f8fafc;border:1px solid #d7e0ea;border-radius:8px;padding:14px;text-align:center}
  .tile-val{font-size:26px;font-weight:bold;color:#0e274a}
  .tile-label{font-size:11px;color:#51647a;text-transform:uppercase;margin-top:4px}
</style></head>
<body>
  <div class="banner ${meta.cls}">${escHtml(meta.text)}</div>
  <p>Dear Team,</p>
  <p>Following the on-site audit at ${escHtml(branch)} on ${date}, the outcome is <strong>${escHtml(meta.text)}</strong>.</p>
  <div class="tiles">
    <div class="tile"><div class="tile-val">${escHtml(files)}</div><div class="tile-label">Files Checked</div></div>
    <div class="tile"><div class="tile-val">${rke}</div><div class="tile-label">Record Keeping Errors</div></div>
    <div class="tile"><div class="tile-val">${tcfRb}</div><div class="tile-label">TCF / RB Issues</div></div>
  </div>
  <p>The full audit findings report is attached for your review.</p>
  <p>Please complete the actions noted on the report and upload the completed document to the audit folder on Compliance Manager within 2 weeks of the audit date (${escHtml(date)}).</p>
  ${failCallout}
  <p>Kind regards,<br>${escHtml(auditor)}</p>
</body></html>`.trim();
  }

  function renderReportView() {
    if (!state.report) state.report = { outcome: '', filesChecked: '' };
    const outcomeEl = document.getElementById('report-outcome');
    const filesEl = document.getElementById('report-files-checked');
    if (outcomeEl) outcomeEl.value = state.report.outcome || '';
    if (filesEl) filesEl.value = state.report.filesChecked || '';

    const meta = outcomeMeta(state.report.outcome);
    const banner = document.getElementById('report-banner');
    if (banner) {
      banner.className = `report-banner ${meta.cls}`;
      banner.textContent = meta.text;
    }

    const tiles = document.getElementById('report-tiles');
    if (tiles) {
      tiles.innerHTML = `
        <div class="kpi-card"><div class="kpi-label">Files Checked</div><div class="kpi-val">${escHtml(state.report.filesChecked || '—')}</div></div>
        <div class="kpi-card"><div class="kpi-label">Record Keeping Errors</div><div class="kpi-val">${getRkeCount()}</div></div>
        <div class="kpi-card"><div class="kpi-label">TCF / RB Issues</div><div class="kpi-val">${getTcfRbCount()}</div></div>`;
    }

    const html = generateReportHtml();
    const preview = document.getElementById('report-preview');
    const source = document.getElementById('report-html-source');
    if (preview) preview.innerHTML = html;
    if (source) source.value = html;
  }

  // =========================================================================
  // QUESTION BANK LOADING
  // =========================================================================
  function setQuestionBank(data, sourceLabel) {
    if (!data || !Array.isArray(data.questions) || !data.questions.length) {
      throw new Error('Invalid question bank format: expected a "questions" array.');
    }
    questionBank = data;
    questionMap = new Map(data.questions.map((q) => [q.question_id, q]));

    const statusEl = document.getElementById('bank-status');
    if (statusEl) {
      const ver = data.framework_version ? `v${data.framework_version}` : '';
      statusEl.textContent = `${data.questions.length} coaching & Kahoot! questions loaded ${ver} (${sourceLabel})`.trim();
    }
    const fallbackBanner = document.getElementById('bank-fallback-banner');
    if (fallbackBanner) fallbackBanner.hidden = true;

    // If findings already exist from storage without valid mappings, keep or validate them
    if (state.findings.length) {
      syncKahootFromAudit(false);
    }
    renderAll();
  }

  async function initQuestionBank() {
    try {
      const res = await fetch('/auditsupport/questions.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setQuestionBank(data, 'bundled');
    } catch (err) {
      console.warn('Could not auto-fetch /auditsupport/questions.json:', err);
      const banner = document.getElementById('bank-fallback-banner');
      const reason = document.getElementById('bank-fallback-reason');
      if (banner) banner.hidden = false;
      if (reason) {
        reason.textContent = `Auto-load failed (${err.message}). Load your local compliance_intelligence_framework JSON file to enable mapping and quizzes.`;
      }
      const statusEl = document.getElementById('bank-status');
      if (statusEl) statusEl.textContent = 'Question bank not loaded';
    }
  }

  // =========================================================================
  // TABLE PARSING (RFC-4180 TSV / CSV + XLSX)
  // =========================================================================
  function parseDelimited(text, delimiter) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field);
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
  }

  function detectDelimiter(text) {
    const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
    const tabs = (firstLine.match(/\t/g) || []).length;
    const commas = (firstLine.match(/,/g) || []).length;
    return tabs >= commas && tabs > 0 ? '\t' : (commas > 0 ? ',' : '\t');
  }

  function normalizeHeader(h) {
    return String(h || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function rowsToFindings(rawRows) {
    if (!rawRows || !rawRows.length) return [];

    // Find column indices if first row looks like a header
    const firstNorm = rawRows[0].map(normalizeHeader);
    const findCol = (patterns) => firstNorm.findIndex((h) => patterns.some((p) => h === p || h.includes(p)));

    const idxExec = findCol(['worksheet name', 'sales executive', 'executive', 'exec', 'staff name', 'advisor', 'name']);
    const idxArea = findCol(['audit area', 'area', 'section', 'category']);
    const idxComment = findCol(['original comment', 'comment', 'finding', 'notes', 'issue', 'details']);
    const idxCode = findCol(['code', 'risk code', 'severity', 'type']);
    const idxAction = findCol(['correct action', 'action', 'remediation', 'resolution']);
    const idxUnified = findCol(['unified description', 'unified', 'u5', 'description', 'theme']);

    const looksLikeHeader = [idxExec, idxArea, idxComment, idxCode, idxAction, idxUnified].filter((i) => i >= 0).length >= 2;

    const colMap = looksLikeHeader
      ? {
          exec: idxExec >= 0 ? idxExec : 0,
          area: idxArea >= 0 ? idxArea : 1,
          comment: idxComment >= 0 ? idxComment : 2,
          code: idxCode >= 0 ? idxCode : 3,
          action: idxAction >= 0 ? idxAction : 4,
          unified: idxUnified >= 0 ? idxUnified : 5
        }
      : { exec: 0, area: 1, comment: 2, code: 3, action: 4, unified: 5 };

    const dataRows = looksLikeHeader ? rawRows.slice(1) : rawRows;
    const findings = [];

    dataRows.forEach((r, idx) => {
      const get = (c) => String(r[c] ?? '').replace(/\s+/g, ' ').trim();
      const worksheetName = get(colMap.exec);
      const auditArea = get(colMap.area);
      const originalComment = get(colMap.comment);
      const code = get(colMap.code).toUpperCase();
      const correctAction = get(colMap.action);
      const unifiedDescription = get(colMap.unified);

      if (!worksheetName && !originalComment && !unifiedDescription) return;

      const finding = {
        id: `f-${idx + 1}`,
        included: true,
        worksheetName: worksheetName || 'Unassigned Executive',
        auditArea,
        originalComment,
        code,
        correctAction,
        unifiedDescription,
        questionIds: [],
        confidence: 'review',
        suggestions: []
      };

      const match = autoMapFinding(finding);
      finding.questionIds = match.primary ? [match.primary] : [];
      finding.confidence = match.confidence;
      finding.suggestions = match.suggestions;
      findings.push(finding);
    });

    return findings;
  }

  // =========================================================================
  // SMART AUTO-MAPPING ENGINE
  // =========================================================================
  function expandComplianceText(str) {
    let s = String(str || '').toLowerCase();
    // Preserve important compound phrases before punctuation stripping
    s = s.replace(/d\s*&\s*n\s*2|dn2/g, ' demands needs 2 dn2 ');
    s = s.replace(/\bcdd\b/g, ' cdd commission disclosure ');
    s = s.replace(/\bcd\b/g, ' cd customer declaration ');
    s = s.replace(/\bisd\b/g, ' isd istoredocs ');
    s = s.replace(/\bfa\b/g, ' fa finance agreement ');
    s = s.replace(/\bgmfv\b/g, ' gmfv ownership pcp ');
    s = s.replace(/\bltd\b/g, ' ltd limited company business ');
    s = s.replace(/\bn\/a\b/g, ' na not applicable ');
    s = s.replace(/\bipid\b/g, ' ipid distance sale ');
    s = s.replace(/\bpx\b/g, ' part exchange ');
    return s;
  }

  function tokenize(str) {
    const clean = expandComplianceText(str)
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (!clean) return [];
    return clean.split(/\s+/).filter((w) => w.length > 1 && !STOP_WORDS.has(w));
  }

  function overlapScore(tokensA, tokensBSet) {
    if (!tokensA.length || !tokensBSet.size) return 0;
    let hits = 0;
    const seen = new Set();
    for (const t of tokensA) {
      if (seen.has(t)) continue;
      seen.add(t);
      if (tokensBSet.has(t)) hits += 1;
    }
    return hits / Math.sqrt(seen.size * tokensBSet.size);
  }

  function autoMapFinding(finding) {
    if (!questionBank || !questionBank.questions.length) {
      return { primary: null, confidence: 'review', suggestions: [] };
    }

    const unifiedRaw = String(finding.unifiedDescription || '').trim().toLowerCase();
    const commentRaw = String(finding.originalComment || '').trim().toLowerCase();
    const areaRaw = String(finding.auditArea || '').trim().toLowerCase();
    const actionRaw = String(finding.correctAction || '').trim().toLowerCase();
    const codeRaw = String(finding.code || '').trim().toUpperCase();
    const combinedRaw = `${areaRaw} ${commentRaw} ${actionRaw} ${unifiedRaw}`;

    const unifiedTokens = tokenize(unifiedRaw);
    const commentAreaTokens = tokenize(`${areaRaw} ${commentRaw}`);
    const actionTokens = tokenize(actionRaw);

    const scored = questionBank.questions.map((q) => {
      let score = 0;
      let isExact = false;

      // 1. Exact u5_mappings check
      for (const m of q.u5_mappings || []) {
        const mLow = m.trim().toLowerCase();
        if (unifiedRaw && mLow === unifiedRaw) {
          score += 1000;
          isExact = true;
        } else if (unifiedRaw && (mLow.includes(unifiedRaw) || unifiedRaw.includes(mLow))) {
          score += 220;
        }
        if (commentRaw && commentRaw.includes(mLow)) {
          score += 260;
        }
      }

      // 2. Weighted token similarity
      const u5Set = new Set(tokenize((q.u5_mappings || []).join(' ')));
      const topicSet = new Set(tokenize(q.topic));
      const vcSet = new Set(tokenize(`${q.verbal_coaching?.question || ''} ${q.verbal_coaching?.correct_action || ''} ${q.verbal_coaching?.answer || ''}`));

      score += overlapScore(unifiedTokens, u5Set) * 140;
      score += overlapScore(unifiedTokens, topicSet) * 105;
      score += overlapScore(commentAreaTokens, u5Set) * 125;
      score += overlapScore(commentAreaTokens, topicSet) * 95;
      score += overlapScore(commentAreaTokens, vcSet) * 55;
      score += overlapScore(actionTokens, vcSet) * 45;

      // 3. Domain-specific high-precision disambiguation boosters
      const qid = q.question_id;

      // Finance proposed before CDD vs CD signed after CDD vs Finance proposed before iSD file created
      const mentionsPropBeforeCdd = /(finance\s+propos|propos\w*\s+before\s+cdd|before\s+cdd\s+signed)/.test(combinedRaw);
      const mentionsBeforeFileCreated = /(before\s+(the\s+)?(isd\s+)?file\s+(was\s+)?created|proposed\s+before\s+isd)/.test(combinedRaw);
      const mentionsCdCddSeq = /(\bcd\b.*(after|before).*cdd|cd\s+and\s+cdd\s+signature\s+sequence|cd\s*-\s*dates)/.test(combinedRaw);

      if (qid === 'Q05' && mentionsPropBeforeCdd) score += 260;
      if (qid === 'Q43' && mentionsBeforeFileCreated) score += 170;
      if (qid === 'Q01' && mentionsCdCddSeq && !mentionsPropBeforeCdd) score += 230;
      if (qid === 'Q01' && mentionsPropBeforeCdd) score -= 45;

      // Manually signed / N/A without evidence vs missing signature
      if (qid === 'Q33' && /(marked\s+(as\s+)?manually|manually\s+signed)/.test(combinedRaw)) score += 250;
      if (qid === 'Q34' && /(marked\s+(as\s+)?n\/?a|not\s+applicable)/.test(combinedRaw) && !/warranty/.test(combinedRaw)) score += 190;
      if (qid === 'Q29' && /(never\s+signed|not\s+signed|unsigned|missing\s+.*signature|signed\s+by\s+both)/.test(combinedRaw)) score += 155;

      // Finance balance mismatch / negative equity
      if (qid === 'Q45' && /(negative\s+equity|balance\s+mismatch|finance\s+balance|amounts?\s+match.*mismatch|does\s+not\s+match\s+finance)/.test(combinedRaw)) score += 270;

      // GMFV / PCP / HP ownership intent vs general funding method inconsistency
      const mentionsGmfv = /\bgmfv\b|balloon|ownership\s+intent/.test(combinedRaw);
      if (qid === 'Q10' && mentionsGmfv) score += 280;
      if (qid === 'Q07' && /(funding\s+method|funding\s+type)/.test(combinedRaw) && !mentionsGmfv) score += 170;

      // Other high-signal compliance patterns
      if (qid === 'Q02' && /24\s*-?\s*hour|file\s+created\s+late|outside\s+24/.test(combinedRaw)) score += 220;
      if (qid === 'Q03' && /order\s+form/.test(combinedRaw)) score += 180;
      if (qid === 'Q04' && /ewmg\s+cdd|commission\s+disclosure.*missing|identifiers/.test(combinedRaw)) score += 160;
      if (qid === 'Q06' && /(lender|provider)\s+cdd|commission.*mismatch/.test(combinedRaw)) score += 190;
      if (qid === 'Q08' && /annual\s+mileage.*(missing|incorrect)/.test(combinedRaw)) score += 180;
      if (qid === 'Q09' && /mileage.*(differ|mismatch)/.test(combinedRaw)) score += 190;
      if (qid === 'Q12' && /(ltd|limited\s+company|business\s+customer).*insur|ineligible\s+insur/.test(combinedRaw)) score += 200;
      if (qid === 'Q22' && /(distance\s+sale|ipid)/.test(combinedRaw)) score += 220;
      if (qid === 'Q23' && /signed\s+before\s+(vehicle\s+)?handover|premature/.test(combinedRaw)) score += 200;
      if (qid === 'Q24' && /delivery\s+date.*(incorrect|not\s+updated)/.test(combinedRaw)) score += 180;
      if (qid === 'Q25' && /delivery\s+date.*(dn2|demands)/.test(combinedRaw)) score += 200;
      if (qid === 'Q27' && /(dn2|d&n2|demands\s*&\s*needs\s*2).*(timing|signature|handover)/.test(combinedRaw)) score += 190;
      if (qid === 'Q28' && /staff\s+and\s+customer\s+signature\s+dates?\s+differ/.test(combinedRaw)) score += 210;
      if (qid === 'Q30' && /supplementary\s+invoice.*overdue/.test(combinedRaw)) score += 190;
      if (qid === 'Q31' && /supplementary\s+invoice/.test(combinedRaw)) score += 140;
      if (qid === 'Q32' && /warranty.*(n\/?a|not\s+applicable)/.test(combinedRaw)) score += 240;
      if (qid === 'Q35' && /14\s*-?\s*day|moratorium/.test(combinedRaw)) score += 230;
      if (qid === 'Q36' && /(blank|wrong\s+party|overwritten).*cdd/.test(combinedRaw)) score += 220;
      if (qid === 'Q37' && /adequate\s+explanation/.test(combinedRaw)) score += 200;
      if (qid === 'Q38' && /vulnerab/.test(combinedRaw)) score += 240;
      if (qid === 'Q39' && /proof\s+of\s+proposal/.test(combinedRaw)) score += 220;
      if (qid === 'Q40' && /7\s*-?\s*day|overdue\s+file|closure\s+deadline/.test(combinedRaw)) score += 210;
      if (qid === 'Q41' && /finance\s+proposal.*(incomplete|not\s+signed|unsigned)/.test(combinedRaw)) score += 200;
      if (qid === 'Q42' && /driving\s+licen[cs]e|address\s+mismatch/.test(combinedRaw)) score += 230;
      if (qid === 'Q44' && /zero\s+commission/.test(combinedRaw)) score += 230;
      if (qid === 'Q46' && /business\s+use/.test(combinedRaw)) score += 220;
      if (qid === 'Q47' && /file\s+notes?.*(unsigned|not\s+actioned)/.test(combinedRaw)) score += 210;
      if (qid === 'Q48' && /password\s*(lock|protect)/.test(combinedRaw)) score += 240;
      if (qid === 'Q49' && /missing\s+from\s+provider|finance\s+agreement.*missing/.test(combinedRaw)) score += 180;
      if (qid === 'Q50' && /third\s*-?\s*party|direct\s+finance/.test(combinedRaw)) score += 220;
      if (qid === 'Q51' && /(illegible|unreadable|corrupt)/.test(combinedRaw)) score += 200;

      // Small tie-breaker for matching risk code
      if (codeRaw && Array.isArray(q.risk_codes) && q.risk_codes.includes(codeRaw)) {
        score += 4;
      }

      return { qid, score, isExact };
    });

    scored.sort((a, b) => b.score - a.score);
    const top = scored[0];
    let confidence = 'review';
    if (top.isExact) confidence = 'exact';
    else if (top.score >= 150) confidence = 'high';
    else if (top.score >= 70) confidence = 'medium';

    return {
      primary: top ? top.qid : null,
      confidence,
      suggestions: scored.slice(0, 4).map((s) => s.qid)
    };
  }

  // =========================================================================
  // DERIVED MODELS (EXECUTIVES, SUPERVISORS, DEDUPLICATED QUESTIONS)
  // =========================================================================
  function getIncludedFindings() {
    return state.findings.filter((f) => f.included && Array.isArray(f.questionIds) && f.questionIds.length > 0);
  }

  function getExecutivesList() {
    const map = new Map();
    getIncludedFindings().forEach((f) => {
      const name = f.worksheetName || 'Unassigned Executive';
      if (!map.has(name)) {
        map.set(name, {
          key: `exec:${name}`,
          role: 'exec',
          name,
          title: 'Sales Executive',
          findings: [],
          questionsMap: new Map()
        });
      }
      const person = map.get(name);
      person.findings.push(f);
      f.questionIds.forEach((qid) => {
        if (!questionMap.has(qid)) return;
        if (!person.questionsMap.has(qid)) {
          person.questionsMap.set(qid, { qid, question: questionMap.get(qid), findings: [] });
        }
        const entry = person.questionsMap.get(qid);
        if (!entry.findings.some((x) => x.id === f.id)) {
          entry.findings.push(f);
        }
      });
    });

    return Array.from(map.values()).map((p) => ({
      ...p,
      questions: Array.from(p.questionsMap.values())
    }));
  }

  function getBranchQuestions() {
    const qMap = new Map();
    getIncludedFindings().forEach((f) => {
      f.questionIds.forEach((qid) => {
        if (!questionMap.has(qid)) return;
        if (!qMap.has(qid)) {
          qMap.set(qid, { qid, question: questionMap.get(qid), findings: [] });
        }
        const entry = qMap.get(qid);
        if (!entry.findings.some((x) => x.id === f.id)) {
          entry.findings.push(f);
        }
      });
    });
    return Array.from(qMap.values());
  }

  function getSupervisorsList() {
    const includedFindings = getIncludedFindings();
    if (!includedFindings.length) return [];
    const branchQuestions = getBranchQuestions();
    return state.supervisors.map((sup, i) => {
      const cleanName = (sup.name || '').trim() || `Supervisor ${i + 1}`;
      return {
        key: `sup:${sup.id}`,
        supId: sup.id,
        role: 'sup',
        name: cleanName,
        title: (sup.title || '').trim() || 'Supervisor',
        findings: includedFindings,
        questions: branchQuestions
      };
    });
  }

  function getAllPeople() {
    return [...getExecutivesList(), ...getSupervisorsList()];
  }

  function getResponse(personKey, qid) {
    return state.responses?.[personKey]?.[qid] || { verdict: null, notes: '' };
  }

  function setResponse(personKey, qid, patch) {
    if (!state.responses[personKey]) state.responses[personKey] = {};
    const prev = state.responses[personKey][qid] || { verdict: null, notes: '' };
    state.responses[personKey][qid] = { ...prev, ...patch };
    saveState();
  }

  function getOpeningResponse(personKey, oqId) {
    return state.openingResponses?.[personKey]?.[oqId] || '';
  }

  function setOpeningResponse(personKey, oqId, text) {
    if (!state.openingResponses) state.openingResponses = {};
    if (!state.openingResponses[personKey]) state.openingResponses[personKey] = {};
    state.openingResponses[personKey][oqId] = text;
    saveState();
  }

  function countOpeningResponses(personKey) {
    return OPENING_QUESTIONS.filter((oq) => getOpeningResponse(personKey, oq.id).trim().length > 0).length;
  }

  function getPersonStats(person) {
    let correct = 0;
    let incorrect = 0;
    let pending = 0;
    person.questions.forEach((qItem) => {
      const r = getResponse(person.key, qItem.qid);
      if (r.verdict === 'correct') correct++;
      else if (r.verdict === 'incorrect') incorrect++;
      else pending++;
    });
    const total = person.questions.length;
    const answered = correct + incorrect;
    const pct = answered > 0 ? Math.round((correct / answered) * 100) : null;
    const obsCount = person.findings.filter((f) => f.code === 'OBS').length;
    const rkeCount = person.findings.filter((f) => f.code === 'RKE' || f.code === 'RB').length;
    return { total, correct, incorrect, pending, answered, pct, obsCount, rkeCount };
  }

  // =========================================================================
  // KAHOOT SYNC
  // =========================================================================
  function makeKahootItemFromBank(qid, isExtra = false) {
    const q = questionMap.get(qid);
    if (!q) return null;
    return {
      qid,
      included: true,
      isExtra,
      question: q.kahoot.question,
      options: [...q.kahoot.options],
      correct_index: q.kahoot.correct_index,
      time_limit_seconds: q.kahoot.time_limit_seconds || 30
    };
  }

  function syncKahootFromAudit(showNotice = false) {
    if (!questionBank) return;
    const branchQids = getBranchQuestions().map((b) => b.qid);
    const branchSet = new Set(branchQids);
    const existingById = new Map(state.kahoot.items.map((item) => [item.qid, item]));

    // Preserve existing order for items that are still in branch or marked as extra
    const nextItems = [];
    const added = new Set();

    state.kahoot.items.forEach((item) => {
      if (branchSet.has(item.qid)) {
        nextItems.push({ ...item, isExtra: false });
        added.add(item.qid);
      } else if (item.isExtra && questionMap.has(item.qid)) {
        nextItems.push(item);
        added.add(item.qid);
      }
    });

    // Append newly discovered audit questions
    branchQids.forEach((qid) => {
      if (!added.has(qid)) {
        const fresh = makeKahootItemFromBank(qid, false);
        if (fresh) nextItems.push(fresh);
      }
    });

    state.kahoot.items = nextItems;
    saveState();
    if (showNotice) showToast('Kahoot! quiz synced with current audit findings.');
  }

  // =========================================================================
  // RENDERING: NAVIGATION & BADGES
  // =========================================================================
  function renderNavAndBadges() {
    const includedFindings = getIncludedFindings();
    const people = getAllPeople();
    let totalQ = 0;
    let answeredQ = 0;
    people.forEach((p) => {
      const s = getPersonStats(p);
      totalQ += s.total;
      answeredQ += s.answered;
    });

    const activeKahoot = state.kahoot.items.filter((k) => k.included).length;

    document.getElementById('badge-findings').textContent = String(includedFindings.length);
    document.getElementById('badge-debriefs').textContent = `${answeredQ}/${totalQ}`;
    document.getElementById('badge-kahoot').textContent = String(activeKahoot);

    const startReportBtn = document.getElementById('btn-start-report');
    if (startReportBtn) startReportBtn.disabled = includedFindings.length === 0;

    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const isActive = btn.dataset.view === state.activeView;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-current', isActive ? 'page' : 'false');
    });

    ['import', 'report', 'debriefs', 'summary', 'kahoot'].forEach((v) => {
      const sec = document.getElementById(`view-${v}`);
      if (sec) sec.hidden = state.activeView !== v;
    });
  }

  // =========================================================================
  // RENDERING: PAGE 1 (IMPORT & MAPPING)
  // =========================================================================
  function renderImportView() {
    document.getElementById('meta-branch').value = state.meta.branch || '';
    document.getElementById('meta-date').value = state.meta.auditDate || todayISO();
    document.getElementById('meta-auditor').value = state.meta.auditor || '';

    const pasteEl = document.getElementById('paste-input');
    if (document.activeElement !== pasteEl && pasteEl.value !== state.rawInput) {
      pasteEl.value = state.rawInput || '';
    }

    renderSupervisorsEditor();
    renderMappingTable();
  }

  function renderSupervisorsEditor() {
    const container = document.getElementById('supervisors-list');
    container.innerHTML = state.supervisors.map((sup, idx) => `
      <div class="supervisor-row" data-sup-id="${escHtml(sup.id)}">
        <input type="text" class="sup-name-input" value="${escHtml(sup.name)}" placeholder="Supervisor ${idx + 1} name" aria-label="Supervisor ${idx + 1} name" />
        <input type="text" class="sup-title-input" value="${escHtml(sup.title || '')}" placeholder="Role (e.g. Sales Manager)" aria-label="Supervisor ${idx + 1} role" />
        <button type="button" class="btn btn-ghost btn-sm btn-remove-sup" ${state.supervisors.length <= 1 ? 'disabled' : ''} title="Remove supervisor">✕</button>
      </div>
    `).join('');
  }

  function buildQuestionSelectHtml(selectedQid, suggestions) {
    if (!questionBank) return '<option value="">Question bank not loaded</option>';
    const sugSet = new Set(suggestions || []);
    const sugOptions = (suggestions || [])
      .filter((id) => questionMap.has(id))
      .map((id) => {
        const q = questionMap.get(id);
        return `<option value="${escHtml(id)}" ${id === selectedQid ? 'selected' : ''}>${escHtml(id)} — ${escHtml(q.topic)}</option>`;
      }).join('');

    const allOptions = questionBank.questions.map((q) => {
      const mark = sugSet.has(q.question_id) ? '★ ' : '';
      return `<option value="${escHtml(q.question_id)}" ${q.question_id === selectedQid ? 'selected' : ''}>${mark}${escHtml(q.question_id)} — ${escHtml(q.topic)}</option>`;
    }).join('');

    return `
      <optgroup label="Top Suggested Matches">${sugOptions}</optgroup>
      <optgroup label="All Questions (Q01–Q${questionBank.questions.length})">${allOptions}</optgroup>
    `;
  }

  function renderMappingTable() {
    const card = document.getElementById('mapping-card');
    if (!state.findings.length) {
      card.hidden = true;
      return;
    }
    card.hidden = false;

    const included = getIncludedFindings();
    const execs = getExecutivesList();
    const branchQs = getBranchQuestions();
    const reviewCount = included.filter((f) => f.confidence === 'review').length;

    document.getElementById('mapping-summary-line').textContent =
      `Review auto-mapped questions below before starting on-site debriefs. Add a secondary question if a single comment covers two issues.`;

    document.getElementById('mapping-stats-ribbon').innerHTML = `
      <span class="stat-chip">${included.length} / ${state.findings.length} Findings Active</span>
      <span class="stat-chip">${execs.length} Sales Executive${execs.length === 1 ? '' : 's'}</span>
      <span class="stat-chip">${state.supervisors.length} Supervisor${state.supervisors.length === 1 ? '' : 's'}</span>
      <span class="stat-chip">${branchQs.length} Unique Coaching Topic${branchQs.length === 1 ? '' : 's'}</span>
      ${reviewCount > 0 ? `<span class="stat-chip" style="background:var(--amber-bg);color:var(--amber);border-color:var(--amber-border);">${reviewCount} Needs Review</span>` : ''}
    `;

    const tbody = document.getElementById('mapping-tbody');
    tbody.innerHTML = state.findings.map((f) => {
      const qIds = f.questionIds.length ? f.questionIds : [''];
      const selectsHtml = qIds.map((qid, slotIdx) => `
        <div class="map-select-row">
          <select class="map-q-select" data-finding-id="${escHtml(f.id)}" data-slot="${slotIdx}" aria-label="Mapped question for ${escHtml(f.worksheetName)}">
            ${buildQuestionSelectHtml(qid, f.suggestions)}
          </select>
          ${slotIdx > 0 ? `<button type="button" class="btn btn-ghost btn-xs btn-remove-qslot" data-finding-id="${escHtml(f.id)}" data-slot="${slotIdx}" title="Remove secondary question">✕</button>` : ''}
        </div>
      `).join('');

      const confLabels = {
        exact: 'Exact U5',
        high: 'High Match',
        medium: 'Medium Match',
        review: 'Check Match',
        manual: 'Manual'
      };

      return `
        <tr class="${f.included ? '' : 'is-excluded'}" data-finding-id="${escHtml(f.id)}">
          <td>
            <input type="checkbox" class="finding-include-chk" data-finding-id="${escHtml(f.id)}" ${f.included ? 'checked' : ''} aria-label="Include finding" />
          </td>
          <td class="cell-exec">${escHtml(f.worksheetName)}</td>
          <td>
            <div>${escHtml(f.auditArea || '—')}</div>
            ${f.code ? `<span class="code-badge ${codeBadgeClass(f.code)}">${escHtml(f.code)}</span>` : ''}
          </td>
          <td>
            <div class="cell-comment">${escHtml(f.originalComment || '—')}</div>
            ${f.correctAction ? `<div class="cell-action-note"><strong>Action:</strong> ${escHtml(f.correctAction)}</div>` : ''}
          </td>
          <td>${escHtml(f.unifiedDescription || '—')}</td>
          <td>
            <div class="map-select-stack">
              ${selectsHtml}
              <div class="map-meta-row">
                <span class="conf-badge conf-${escHtml(f.confidence || 'review')}">${confLabels[f.confidence] || 'Review'}</span>
                <button type="button" class="btn btn-ghost btn-xs btn-add-qslot" data-finding-id="${escHtml(f.id)}">+ Add 2nd Q</button>
              </div>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  // =========================================================================
  // RENDERING: PAGE 2 (VERBAL DEBRIEFS)
  // =========================================================================
  function renderDebriefsView() {
    const emptyEl = document.getElementById('debriefs-empty');
    const layoutEl = document.getElementById('debriefs-layout');

    const execs = getExecutivesList();
    const sups = getSupervisorsList();
    const allPeople = [...execs, ...sups];

    if (!allPeople.length) {
      emptyEl.hidden = false;
      layoutEl.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    layoutEl.hidden = false;

    if (!state.activePersonKey || !allPeople.some((p) => p.key === state.activePersonKey)) {
      state.activePersonKey = allPeople[0].key;
      saveState();
    }

    document.getElementById('sidebar-exec-count').textContent = String(execs.length);
    document.getElementById('sidebar-sup-count').textContent = String(sups.length);

    const renderPersonBtn = (p) => {
      const s = getPersonStats(p);
      const isDone = s.total > 0 && s.pending === 0;
      const isActive = p.key === state.activePersonKey;
      const subText = p.role === 'exec'
        ? `${p.findings.length} finding${p.findings.length === 1 ? '' : 's'} · ${s.total} Q${s.total === 1 ? '' : 's'}`
        : `${p.title} · Cumulative (${s.total} Q${s.total === 1 ? '' : 's'})`;
      return `
        <button type="button" class="person-btn ${isActive ? 'is-active' : ''}" data-person-key="${escHtml(p.key)}">
          <div>
            <div class="person-btn-name">${escHtml(p.name)}</div>
            <div class="person-btn-sub">${escHtml(subText)}</div>
          </div>
          <span class="person-progress ${isDone ? 'is-done' : ''}">${isDone ? '✓ ' : ''}${s.answered}/${s.total}</span>
        </button>
      `;
    };

    document.getElementById('sidebar-exec-list').innerHTML = execs.map(renderPersonBtn).join('');
    document.getElementById('sidebar-sup-list').innerHTML = sups.map(renderPersonBtn).join('');

    const activePerson = allPeople.find((p) => p.key === state.activePersonKey) || allPeople[0];
    const pStats = getPersonStats(activePerson);

    const headerEl = document.getElementById('debrief-person-header');
    headerEl.innerHTML = `
      <div>
        <span class="role-pill ${activePerson.role === 'exec' ? 'role-exec' : 'role-sup'}">
          ${activePerson.role === 'exec' ? 'Sales Executive Debrief' : `${escHtml(activePerson.title)} · Cumulative Branch Debrief`}
        </span>
        <h2>${escHtml(activePerson.name)}</h2>
        <p class="muted-sm">
          ${escHtml(state.meta.branch || 'Branch not set')} · ${escHtml(formatDateDisplay(state.meta.auditDate))}
          · ${activePerson.findings.length} audit finding${activePerson.findings.length === 1 ? '' : 's'} mapped to ${pStats.total} unique question${pStats.total === 1 ? '' : 's'}
        </p>
      </div>
      <div class="debrief-score-pills">
        <span class="score-pill correct">✓ ${pStats.correct} Correct</span>
        <span class="score-pill incorrect">✗ ${pStats.incorrect} Incorrect</span>
        <span class="score-pill">${pStats.pending} Remaining</span>
      </div>
    `;

    document.getElementById('toggle-hide-answers').checked = !!state.hideAnswers;

    const currentIdx = allPeople.findIndex((p) => p.key === activePerson.key);
    const nextBtn = document.getElementById('btn-next-person');
    if (currentIdx >= 0 && currentIdx < allPeople.length - 1) {
      nextBtn.textContent = `Next: ${allPeople[currentIdx + 1].name} →`;
      nextBtn.disabled = false;
    } else {
      nextBtn.textContent = 'View Debrief Summary →';
      nextBtn.disabled = false;
    }

    const openingEl = document.getElementById('debrief-opening-section');
    const openingAnswered = countOpeningResponses(activePerson.key);
    openingEl.innerHTML = `
      <div class="card opening-card">
        <details class="opening-details" open>
          <summary>
            <div class="opening-summary-left">
              <h2>Opening Questions — Workflow &amp; Support Check-In</h2>
              <span class="muted-sm">Free-form warm-up conversation with ${escHtml(activePerson.name)}. Click to collapse once complete.</span>
            </div>
            <div class="opening-summary-right">
              <span class="branch-only-pill">Branch Summary only · Not on individual PDF</span>
              <span class="stat-chip" id="opening-progress-chip">${openingAnswered}/${OPENING_QUESTIONS.length} recorded</span>
            </div>
          </summary>
          <div class="opening-body">
            ${OPENING_QUESTIONS.map((oq, idx) => `
              <div class="opening-item">
                <div class="opening-item-head">
                  <span class="opening-num">Opening ${idx + 1}</span>
                  <div class="opening-q-text">“${escHtml(oq.question)}”</div>
                </div>
                ${state.hideAnswers ? '' : `<div class="opening-purpose">${escHtml(oq.purpose)}</div>`}
                <textarea class="opening-textarea"
                  data-person-key="${escHtml(activePerson.key)}"
                  data-oq-id="${escHtml(oq.id)}"
                  rows="2"
                  placeholder="Record ${escHtml(activePerson.name)}'s free-form response…">${escHtml(getOpeningResponse(activePerson.key, oq.id))}</textarea>
              </div>
            `).join('')}
          </div>
        </details>
      </div>
    `;

    const qListEl = document.getElementById('debrief-questions-list');
    qListEl.innerHTML = activePerson.questions.map((qItem, idx) => {
      const q = qItem.question;
      const resp = getResponse(activePerson.key, q.question_id);
      const statusClass = resp.verdict === 'correct'
        ? 'status-correct'
        : resp.verdict === 'incorrect'
          ? 'status-incorrect'
          : '';

      const findingsHtml = qItem.findings.map((f) => `
        <div class="finding-context-item">
          ${activePerson.role === 'sup' ? `<strong>${escHtml(f.worksheetName)}</strong> · ` : ''}
          <strong>${escHtml(f.auditArea || 'Audit Finding')}</strong>
          ${f.code ? `<span class="code-badge ${codeBadgeClass(f.code)}" style="margin-top:0;margin-left:4px;">${escHtml(f.code)}</span>` : ''}
          — ${escHtml(f.originalComment)}
          ${f.unifiedDescription ? `<span class="muted-sm"> (${escHtml(f.unifiedDescription)})</span>` : ''}
        </div>
      `).join('');

      const coachingHtml = state.hideAnswers
        ? `<div class="coaching-hidden-notice">Model answer &amp; coaching guidance hidden (screen-share mode). Uncheck "Hide model answers" above to reveal.</div>`
        : `
          <div class="coaching-reference">
            <div><strong>Model Answer:</strong> ${escHtml(q.verbal_coaching.answer)}</div>
            <div><strong>Why It Matters:</strong> ${escHtml(q.verbal_coaching.why_it_matters)}</div>
            <div><strong>Correct Action:</strong> ${escHtml(q.verbal_coaching.correct_action)}</div>
          </div>
        `;

      return `
        <article class="q-card ${statusClass}" data-qid="${escHtml(q.question_id)}">
          <div class="q-card-top">
            <div class="q-id-group">
              <span class="q-id-badge">Q${idx + 1} · ${escHtml(q.question_id)}</span>
              <span class="q-topic">${escHtml(q.topic)}</span>
            </div>
            <div class="btn-row">
              ${(q.risk_codes || []).map((rc) => `<span class="code-badge ${codeBadgeClass(rc)}" style="margin-top:0;">${escHtml(rc)}</span>`).join('')}
            </div>
          </div>

          <div class="findings-context-box">
            <div class="findings-context-title">
              Triggered by ${qItem.findings.length} Audit Finding${qItem.findings.length === 1 ? '' : 's'}
            </div>
            ${findingsHtml}
          </div>

          <div class="verbal-question-text">“${escHtml(q.verbal_coaching.question)}”</div>

          ${coachingHtml}

          <div class="answer-controls-row">
            <div class="verdict-buttons">
              <button type="button" class="verdict-btn btn-correct ${resp.verdict === 'correct' ? 'is-selected' : ''}"
                data-person-key="${escHtml(activePerson.key)}" data-qid="${escHtml(q.question_id)}" data-verdict="correct">
                ✓ Correct
              </button>
              <button type="button" class="verdict-btn btn-incorrect ${resp.verdict === 'incorrect' ? 'is-selected' : ''}"
                data-person-key="${escHtml(activePerson.key)}" data-qid="${escHtml(q.question_id)}" data-verdict="incorrect">
                ✗ Incorrect
              </button>
            </div>
            <div class="notes-field">
              <textarea class="debrief-notes-input"
                data-person-key="${escHtml(activePerson.key)}"
                data-qid="${escHtml(q.question_id)}"
                rows="2"
                placeholder="Optional coaching notes, commitments, or follow-up actions…">${escHtml(resp.notes || '')}</textarea>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  // =========================================================================
  // RENDERING: PAGE 3 (DEBRIEF SUMMARY)
  // =========================================================================
  function renderSummaryView() {
    const emptyEl = document.getElementById('summary-empty');
    const contentEl = document.getElementById('summary-content');
    const includedFindings = getIncludedFindings();

    if (!includedFindings.length) {
      emptyEl.hidden = false;
      contentEl.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    contentEl.hidden = false;

    const execs = getExecutivesList();
    const sups = getSupervisorsList();
    const branchQs = getBranchQuestions();

    const sumPeople = (list) => list.reduce((acc, p) => {
      const s = getPersonStats(p);
      acc.total += s.total;
      acc.correct += s.correct;
      acc.incorrect += s.incorrect;
      acc.pending += s.pending;
      acc.answered += s.answered;
      return acc;
    }, { total: 0, correct: 0, incorrect: 0, pending: 0, answered: 0 });

    const execTotals = sumPeople(execs);
    const supTotals = sumPeople(sups);
    const allTotal = execTotals.total + supTotals.total;
    const allAnswered = execTotals.answered + supTotals.answered;
    const execPct = execTotals.answered ? `${Math.round((execTotals.correct / execTotals.answered) * 100)}%` : '—';
    const supPct = supTotals.answered ? `${Math.round((supTotals.correct / supTotals.answered) * 100)}%` : '—';

    document.getElementById('summary-subtitle').textContent =
      `${state.meta.branch || 'Branch not specified'} · Audit Date: ${formatDateDisplay(state.meta.auditDate)}${state.meta.auditor ? ` · Auditor: ${state.meta.auditor}` : ''}`;

    document.getElementById('summary-kpis').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Audit Findings Active</div>
        <div class="kpi-val">${includedFindings.length}</div>
        <div class="kpi-sub">${branchQs.length} unique coaching topics</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Debrief Progress</div>
        <div class="kpi-val">${allAnswered}/${allTotal}</div>
        <div class="kpi-sub">${allTotal ? Math.round((allAnswered / allTotal) * 100) : 0}% of points recorded</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Sales Executives (${execs.length})</div>
        <div class="kpi-val">${execPct}</div>
        <div class="kpi-sub">${execTotals.correct} correct · ${execTotals.incorrect} incorrect · ${execTotals.pending} pending</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Supervisors (${sups.length})</div>
        <div class="kpi-val">${supPct}</div>
        <div class="kpi-sub">${supTotals.correct} correct · ${supTotals.incorrect} incorrect · ${supTotals.pending} pending</div>
      </div>
    `;

    document.getElementById('summary-exec-meta').textContent =
      `${execs.length} sales executive${execs.length === 1 ? '' : 's'} · ${execTotals.correct}/${execTotals.answered} answered correctly`;
    document.getElementById('summary-sup-meta').textContent =
      `${sups.length} supervisor${sups.length === 1 ? '' : 's'} · cumulative coverage of all ${branchQs.length} topics`;

    const renderSummaryRow = (p) => {
      const s = getPersonStats(p);
      return `
        <tr>
          <td>
            <strong>${escHtml(p.name)}</strong>
            ${p.role === 'sup' ? `<div class="muted-sm">${escHtml(p.title)}</div>` : ''}
          </td>
          <td>${p.findings.length} <span class="muted-sm">(${s.obsCount} OBS · ${s.rkeCount} RKE/RB)</span></td>
          <td>${s.answered} / ${s.total}</td>
          <td><span class="num-pill num-green">${s.correct}</span></td>
          <td><span class="num-pill num-red">${s.incorrect}</span></td>
          <td><span class="num-pill num-muted">${s.pending}</span></td>
          <td><strong>${s.pct !== null ? `${s.pct}%` : '—'}</strong></td>
          <td>
            <div class="btn-row">
              <button type="button" class="btn btn-secondary btn-xs btn-open-debrief" data-person-key="${escHtml(p.key)}">Open</button>
              <button type="button" class="btn btn-ghost btn-xs btn-print-row-pdf" data-person-key="${escHtml(p.key)}">PDF</button>
            </div>
          </td>
        </tr>
      `;
    };

    document.getElementById('summary-exec-tbody').innerHTML = execs.map(renderSummaryRow).join('');
    document.getElementById('summary-sup-tbody').innerHTML = sups.map(renderSummaryRow).join('');

    document.getElementById('summary-topic-tbody').innerHTML = branchQs.map((b) => {
      const countFor = (peopleList) => {
        let c = 0, inc = 0, pend = 0;
        peopleList.forEach((p) => {
          if (!p.questions.some((qi) => qi.qid === b.qid)) return;
          const v = getResponse(p.key, b.qid).verdict;
          if (v === 'correct') c++;
          else if (v === 'incorrect') inc++;
          else pend++;
        });
        return { c, inc, pend };
      };
      const ec = countFor(execs);
      const sc = countFor(sups);
      return `
        <tr>
          <td><span class="q-id-badge">${escHtml(b.qid)}</span></td>
          <td><strong>${escHtml(b.question.topic)}</strong></td>
          <td>${b.findings.length}</td>
          <td>
            <span class="num-pill num-green">${ec.c} ✓</span>
            <span class="num-pill num-red">${ec.inc} ✗</span>
            <span class="num-pill num-muted">${ec.pend} …</span>
          </td>
          <td>
            <span class="num-pill num-green">${sc.c} ✓</span>
            <span class="num-pill num-red">${sc.inc} ✗</span>
            <span class="num-pill num-muted">${sc.pend} …</span>
          </td>
        </tr>
      `;
    }).join('');

    const allPeople = [...execs, ...sups];
    let totalOpeningNotes = 0;
    const openingGroupsHtml = OPENING_QUESTIONS.map((oq, idx) => {
      const entries = allPeople
        .map((p) => ({ person: p, text: getOpeningResponse(p.key, oq.id).trim() }))
        .filter((e) => e.text.length > 0);
      totalOpeningNotes += entries.length;

      return `
        <div class="summary-opening-group">
          <div class="summary-opening-q">${idx + 1}. “${escHtml(oq.question)}”</div>
          <div class="summary-opening-purpose">${escHtml(oq.purpose)}</div>
          <div class="summary-opening-responses">
            ${entries.length
              ? entries.map((e) => `
                <div class="summary-opening-resp">
                  <div class="summary-opening-resp-head">
                    <strong>${escHtml(e.person.name)}</strong>
                    <span class="role-pill ${e.person.role === 'exec' ? 'role-exec' : 'role-sup'}" style="margin-bottom:0;">
                      ${escHtml(e.person.role === 'exec' ? 'Sales Executive' : e.person.title)}
                    </span>
                  </div>
                  <div class="summary-opening-resp-text">${escHtml(e.text)}</div>
                </div>
              `).join('')
              : `<div class="muted-sm" style="font-style:italic;">No responses recorded yet for this opening question.</div>`}
          </div>
        </div>
      `;
    }).join('');

    document.getElementById('summary-opening-meta').textContent =
      `${totalOpeningNotes} free-form response${totalOpeningNotes === 1 ? '' : 's'} recorded across ${allPeople.length} team member${allPeople.length === 1 ? '' : 's'} (excluded from individual PDFs)`;
    document.getElementById('summary-opening-list').innerHTML = openingGroupsHtml;
  }

  // =========================================================================
  // RENDERING: PAGE 4 (BRANCH KAHOOT! QUIZ)
  // =========================================================================
  function renderKahootView() {
    const emptyEl = document.getElementById('kahoot-empty');
    const contentEl = document.getElementById('kahoot-content');

    if (!state.kahoot.items.length) {
      emptyEl.hidden = false;
      contentEl.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    contentEl.hidden = false;

    const includedCount = state.kahoot.items.filter((k) => k.included).length;
    const branchQMap = new Map(getBranchQuestions().map((b) => [b.qid, b.findings.length]));

    document.getElementById('kahoot-meta-pills').innerHTML = `
      <span class="stat-chip">${includedCount} Included in Export</span>
      <span class="stat-chip">${state.kahoot.items.length} Total Listed</span>
    `;
    document.getElementById('toggle-kahoot-answers').checked = state.kahoot.showAnswers !== false;

    // Populate "Add bonus question" dropdown
    const inQuiz = new Set(state.kahoot.items.map((k) => k.qid));
    const extraSel = document.getElementById('kahoot-extra-select');
    if (questionBank) {
      const avail = questionBank.questions.filter((q) => !inQuiz.has(q.question_id));
      extraSel.innerHTML = avail.length
        ? avail.map((q) => `<option value="${escHtml(q.question_id)}">${escHtml(q.question_id)} — ${escHtml(q.topic)}</option>`).join('')
        : '<option value="">All 51 bank questions are already in the quiz</option>';
      document.getElementById('btn-add-kahoot-extra').disabled = avail.length === 0;
    }

    // Check Kahoot character limits on included questions
    let overLimitItems = 0;
    state.kahoot.items.forEach((item) => {
      if (!item.included) return;
      if (item.question.length > KAHOOT_Q_LIMIT || item.options.some((o) => o.length > KAHOOT_OPT_LIMIT)) {
        overLimitItems++;
      }
    });
    const limitNotice = document.getElementById('kahoot-limit-notice');
    if (overLimitItems > 0) {
      limitNotice.hidden = false;
      limitNotice.innerHTML = `<strong>Kahoot! Import Length Check:</strong> ${overLimitItems} included question${overLimitItems === 1 ? '' : 's'} exceed Kahoot!'s spreadsheet limits (${KAHOOT_Q_LIMIT} chars for questions / ${KAHOOT_OPT_LIMIT} chars for answers). Shorten any red counters below before uploading the <code>.xlsx</code> to Kahoot!.`;
    } else {
      limitNotice.hidden = true;
    }

    const shapes = ['Answer 1 (Red ▲)', 'Answer 2 (Blue ◆)', 'Answer 3 (Yellow ●)', 'Answer 4 (Green ■)'];

    document.getElementById('kahoot-list').innerHTML = state.kahoot.items.map((item, idx) => {
      const bankQ = questionMap.get(item.qid);
      const hitCount = branchQMap.get(item.qid) || 0;
      const qLen = item.question.length;
      const qOver = qLen > KAHOOT_Q_LIMIT;

      const optionsHtml = item.options.map((opt, optIdx) => {
        const isCorrect = optIdx === item.correct_index;
        const showCorrectStyle = state.kahoot.showAnswers && isCorrect;
        const oOver = opt.length > KAHOOT_OPT_LIMIT;
        return `
          <div class="kahoot-opt ${showCorrectStyle ? 'is-correct' : ''}">
            <div class="kahoot-opt-head">
              <span class="k-shape"><span class="k-dot k-dot-${optIdx}"></span>${shapes[optIdx]}</span>
              <span class="${oOver ? 'char-over' : ''}">${opt.length}/${KAHOOT_OPT_LIMIT}</span>
            </div>
            <input type="text" class="kahoot-opt-input" data-k-idx="${idx}" data-opt-idx="${optIdx}" value="${escHtml(opt)}" />
          </div>
        `;
      }).join('');

      return `
        <article class="kahoot-card ${item.included ? '' : 'is-disabled'}" data-k-idx="${idx}">
          <div class="kahoot-card-head">
            <div class="kahoot-card-title">
              <label class="toggle-check">
                <input type="checkbox" class="kahoot-include-chk" data-k-idx="${idx}" ${item.included ? 'checked' : ''} />
                <span class="kahoot-q-num">#${idx + 1} · ${escHtml(item.qid)}</span>
              </label>
              <strong>${escHtml(bankQ?.topic || item.qid)}</strong>
              ${hitCount > 0
                ? `<span class="helper-chip">${hitCount} audit finding${hitCount === 1 ? '' : 's'}</span>`
                : `<span class="helper-chip" style="background:#f3e8ff;color:#6b21a8;">Bonus Bank Question</span>`}
            </div>
            <div class="btn-row">
              <button type="button" class="btn btn-ghost btn-xs btn-k-up" data-k-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="btn btn-ghost btn-xs btn-k-down" data-k-idx="${idx}" ${idx === state.kahoot.items.length - 1 ? 'disabled' : ''}>↓</button>
              <button type="button" class="btn btn-ghost btn-xs btn-k-reset" data-k-idx="${idx}" title="Reset text to question bank default">Reset</button>
              ${item.isExtra ? `<button type="button" class="btn btn-ghost btn-xs btn-k-remove" data-k-idx="${idx}" title="Remove bonus question">✕</button>` : ''}
            </div>
          </div>

          <div class="kahoot-question-input-wrap">
            <div class="char-row">
              <span>Kahoot! Question</span>
              <span class="${qOver ? 'char-over' : ''}">${qLen}/${KAHOOT_Q_LIMIT} chars</span>
            </div>
            <input type="text" class="kahoot-q-input" data-k-idx="${idx}" value="${escHtml(item.question)}" />
          </div>

          <div class="kahoot-options-grid">
            ${optionsHtml}
          </div>

          <div class="kahoot-card-foot">
            <div>
              ${state.kahoot.showAnswers
                ? `<strong>Correct Answer:</strong> Option ${item.correct_index + 1}`
                : `<span class="muted-sm">Correct answer hidden</span>`}
            </div>
            <div class="btn-row">
              <label>
                Correct:
                <select class="kahoot-correct-select" data-k-idx="${idx}">
                  ${[0, 1, 2, 3].map((i) => `<option value="${i}" ${i === item.correct_index ? 'selected' : ''}>Answer ${i + 1}</option>`).join('')}
                </select>
              </label>
              <label>
                Time limit:
                <select class="kahoot-time-select" data-k-idx="${idx}">
                  ${KAHOOT_TIMES.map((t) => `<option value="${t}" ${t === Number(item.time_limit_seconds) ? 'selected' : ''}>${t}s</option>`).join('')}
                </select>
              </label>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderAll() {
    renderNavAndBadges();
    if (state.activeView === 'import') renderImportView();
    else if (state.activeView === 'report') renderReportView();
    else if (state.activeView === 'debriefs') renderDebriefsView();
    else if (state.activeView === 'summary') renderSummaryView();
    else if (state.activeView === 'kahoot') renderKahootView();
  }

  // =========================================================================
  // PRINT / PERSONALISED PDF GENERATION
  // =========================================================================
  function triggerPrint(htmlContent, suggestedTitle) {
    const printRoot = document.getElementById('print-root');
    const prevTitle = document.title;
    printRoot.innerHTML = htmlContent;
    document.title = suggestedTitle;

    const restore = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    // Fallback restore in case afterprint isn't fired
    setTimeout(() => { document.title = prevTitle; }, 1500);
  }

  function printPersonPdf(personKey) {
    const person = getAllPeople().find((p) => p.key === personKey);
    if (!person) return;
    const stats = getPersonStats(person);
    const branch = state.meta.branch || 'Branch Not Specified';
    const auditDate = formatDateDisplay(state.meta.auditDate);
    const auditor = state.meta.auditor || 'Compliance Auditor';

    const findingsRows = person.findings.map((f) => `
      <tr>
        ${person.role === 'sup' ? `<td><strong>${escHtml(f.worksheetName)}</strong></td>` : ''}
        <td>${escHtml(f.auditArea || '—')}</td>
        <td><strong>${escHtml(f.code || '—')}</strong></td>
        <td>${escHtml(f.originalComment || '—')}</td>
        <td>${escHtml(f.unifiedDescription || '—')}</td>
      </tr>
    `).join('');

    const qBlocks = person.questions.map((qItem, idx) => {
      const q = qItem.question;
      const resp = getResponse(person.key, q.question_id);
      const verdictClass = resp.verdict === 'correct' ? 'is-correct' : resp.verdict === 'incorrect' ? 'is-incorrect' : '';
      const badgeClass = resp.verdict === 'correct' ? 'correct' : resp.verdict === 'incorrect' ? 'incorrect' : 'pending';
      const badgeLabel = resp.verdict === 'correct' ? 'CORRECT' : resp.verdict === 'incorrect' ? 'INCORRECT' : 'NOT RECORDED';

      return `
        <div class="print-q-block ${verdictClass}">
          <div class="print-q-head">
            <div class="print-q-title">Q${idx + 1} (${escHtml(q.question_id)}) — ${escHtml(q.topic)}</div>
            <span class="print-result-badge ${badgeClass}">${badgeLabel}</span>
          </div>
          <div class="print-question-text">${escHtml(q.verbal_coaching.question)}</div>
          <div class="print-detail-row"><strong>Model Answer:</strong> ${escHtml(q.verbal_coaching.answer)}</div>
          <div class="print-detail-row"><strong>Why It Matters:</strong> ${escHtml(q.verbal_coaching.why_it_matters)}</div>
          <div class="print-detail-row"><strong>Correct Action:</strong> ${escHtml(q.verbal_coaching.correct_action)}</div>
          ${resp.notes && resp.notes.trim() ? `<div class="print-notes-box"><strong>Auditor Notes:</strong> ${escHtml(resp.notes.trim())}</div>` : ''}
        </div>
      `;
    }).join('');

    const html = `
      <div class="print-doc">
        <div class="print-banner">
          <div>
            <div class="print-kicker">${person.role === 'exec' ? 'Personalised Compliance Debrief Record' : 'Supervisor Cumulative Audit Debrief Record'}</div>
            <h1>${escHtml(person.name)}</h1>
            <div>${escHtml(person.role === 'exec' ? 'Sales Executive' : person.title)} · ${escHtml(branch)}</div>
          </div>
          <div style="text-align:right;">
            <div class="print-kicker">Debrief Score</div>
            <div style="font-size:18pt;font-weight:700;">${stats.correct} / ${stats.total}</div>
            <div style="font-size:9pt;color:#d7e2ee;">${stats.incorrect} incorrect · ${stats.pending} pending</div>
          </div>
        </div>

        <div class="print-meta-grid">
          <div><strong>Branch</strong>${escHtml(branch)}</div>
          <div><strong>Audit Date</strong>${escHtml(auditDate)}</div>
          <div><strong>Auditor</strong>${escHtml(auditor)}</div>
          <div><strong>Findings Reviewed</strong>${person.findings.length} (${stats.total} topic${stats.total === 1 ? '' : 's'})</div>
        </div>

        <h2 class="print-section-title">${person.role === 'exec' ? 'Your Audit Findings Reviewed' : 'Cumulative Branch Findings Reviewed'}</h2>
        <table class="print-table">
          <thead>
            <tr>
              ${person.role === 'sup' ? '<th>Executive</th>' : ''}
              <th>Audit Area</th>
              <th>Code</th>
              <th>Original Comment</th>
              <th>Unified Description</th>
            </tr>
          </thead>
          <tbody>${findingsRows}</tbody>
        </table>

        <h2 class="print-section-title">Verbal Debrief Coaching Record &amp; Takeaways</h2>
        ${qBlocks}

        <div class="print-footer">
          <span>OmniHub Audit Support · Internal Compliance Coaching Record</span>
          <span>Generated ${escHtml(formatDateDisplay(todayISO()))}</span>
        </div>
      </div>
    `;

    const title = `Debrief - ${person.name}${state.meta.branch ? ` - ${state.meta.branch}` : ''}`;
    triggerPrint(html, title);
  }

  function printSummaryPdf() {
    const execs = getExecutivesList();
    const sups = getSupervisorsList();
    const branchQs = getBranchQuestions();
    const branch = state.meta.branch || 'Branch Not Specified';
    const auditDate = formatDateDisplay(state.meta.auditDate);
    const auditor = state.meta.auditor || 'Compliance Auditor';

    const makeRows = (list) => list.map((p) => {
      const s = getPersonStats(p);
      return `
        <tr>
          <td><strong>${escHtml(p.name)}</strong>${p.role === 'sup' ? ` (${escHtml(p.title)})` : ''}</td>
          <td>${p.findings.length} (${s.obsCount} OBS / ${s.rkeCount} RKE)</td>
          <td>${s.answered} / ${s.total}</td>
          <td>${s.correct}</td>
          <td>${s.incorrect}</td>
          <td>${s.pending}</td>
          <td><strong>${s.pct !== null ? `${s.pct}%` : '—'}</strong></td>
        </tr>
      `;
    }).join('');

    const topicRows = branchQs.map((b) => {
      const tally = (list) => {
        let c = 0, i = 0, p = 0;
        list.forEach((person) => {
          if (!person.questions.some((q) => q.qid === b.qid)) return;
          const v = getResponse(person.key, b.qid).verdict;
          if (v === 'correct') c++;
          else if (v === 'incorrect') i++;
          else p++;
        });
        return `${c} ✓ / ${i} ✗ / ${p} pending`;
      };
      return `
        <tr>
          <td><strong>${escHtml(b.qid)}</strong></td>
          <td>${escHtml(b.question.topic)}</td>
          <td>${b.findings.length}</td>
          <td>${tally(execs)}</td>
          <td>${tally(sups)}</td>
        </tr>
      `;
    }).join('');

    const html = `
      <div class="print-doc">
        <div class="print-banner">
          <div>
            <div class="print-kicker">Management Debrief Summary Report</div>
            <h1>${escHtml(branch)}</h1>
            <div>Audit Date: ${escHtml(auditDate)} · Auditor: ${escHtml(auditor)}</div>
          </div>
          <div style="text-align:right;">
            <div class="print-kicker">Scope</div>
            <div style="font-size:13pt;font-weight:700;">${execs.length} Execs · ${sups.length} Supervisor${sups.length === 1 ? '' : 's'}</div>
            <div style="font-size:9pt;color:#d7e2ee;">${getIncludedFindings().length} findings · ${branchQs.length} topics</div>
          </div>
        </div>

        <h2 class="print-section-title">Sales Executives Summary</h2>
        <table class="print-table">
          <thead>
            <tr>
              <th>Sales Executive</th>
              <th>Findings</th>
              <th>Reviewed</th>
              <th>Correct</th>
              <th>Incorrect</th>
              <th>Pending</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>${makeRows(execs)}</tbody>
        </table>

        <h2 class="print-section-title">Supervisors Cumulative Summary</h2>
        <table class="print-table">
          <thead>
            <tr>
              <th>Supervisor</th>
              <th>Branch Findings</th>
              <th>Reviewed</th>
              <th>Correct</th>
              <th>Incorrect</th>
              <th>Pending</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>${makeRows(sups)}</tbody>
        </table>

        <h2 class="print-section-title">Branch Coaching Topics Breakdown</h2>
        <table class="print-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Topic</th>
              <th>Findings</th>
              <th>Sales Executives</th>
              <th>Supervisors</th>
            </tr>
          </thead>
          <tbody>${topicRows}</tbody>
        </table>

        <h2 class="print-section-title">Opening Questions — Branch Feedback &amp; Themes</h2>
        ${(() => {
          const allPeople = [...execs, ...sups];
          return OPENING_QUESTIONS.map((oq, idx) => {
            const entries = allPeople
              .map((p) => ({ person: p, text: getOpeningResponse(p.key, oq.id).trim() }))
              .filter((e) => e.text.length > 0);
            return `
              <div class="print-opening-block">
                <div class="print-opening-q">${idx + 1}. “${escHtml(oq.question)}”</div>
                ${entries.length
                  ? entries.map((e) => `
                    <div class="print-opening-item">
                      <strong>${escHtml(e.person.name)}</strong> (${escHtml(e.person.role === 'exec' ? 'Sales Executive' : e.person.title)}): ${escHtml(e.text)}
                    </div>
                  `).join('')
                  : '<div class="print-opening-empty">No responses recorded.</div>'}
              </div>
            `;
          }).join('');
        })()}

        <div class="print-footer">
          <span>OmniHub Audit Support · Branch Debrief Summary</span>
          <span>Generated ${escHtml(formatDateDisplay(todayISO()))}</span>
        </div>
      </div>
    `;

    triggerPrint(html, `Debrief Summary - ${branch}`);
  }

  function printKahootSheet() {
    const included = state.kahoot.items.filter((k) => k.included);
    if (!included.length) {
      showToast('Select at least one Kahoot! question to print.');
      return;
    }
    const branch = state.meta.branch || 'Branch';
    const showAns = state.kahoot.showAnswers !== false;

    const blocks = included.map((item, idx) => `
      <div class="print-q-block">
        <div class="print-q-head">
          <div class="print-q-title">Question ${idx + 1} (${escHtml(item.qid)})</div>
          <span class="print-result-badge pending">${escHtml(item.time_limit_seconds)}s</span>
        </div>
        <div class="print-question-text">${escHtml(item.question)}</div>
        ${item.options.map((opt, oi) => `
          <div class="print-detail-row">
            <strong>${oi + 1}.</strong> ${escHtml(opt)} ${showAns && oi === item.correct_index ? '<strong>[CORRECT]</strong>' : ''}
          </div>
        `).join('')}
      </div>
    `).join('');

    const html = `
      <div class="print-doc">
        <div class="print-banner">
          <div>
            <div class="print-kicker">Personalised Branch Kahoot! Quiz ${showAns ? '(Answer Key)' : '(Question Sheet)'}</div>
            <h1>${escHtml(branch)}</h1>
            <div>Audit Date: ${escHtml(formatDateDisplay(state.meta.auditDate))} · ${included.length} Questions</div>
          </div>
        </div>
        ${blocks}
        <div class="print-footer">
          <span>OmniHub Audit Support · Branch Kahoot! Quiz</span>
          <span>Generated ${escHtml(formatDateDisplay(todayISO()))}</span>
        </div>
      </div>
    `;

    triggerPrint(html, `Kahoot Quiz - ${branch}`);
  }

  // =========================================================================
  // EXPORTS (KAHOOT XLSX, SUMMARY CSV, SESSION JSON)
  // =========================================================================
  function exportKahootXlsx() {
    if (typeof XLSX === 'undefined') {
      showToast('SheetJS library did not load — check internet connection.');
      return;
    }
    const included = state.kahoot.items.filter((k) => k.included);
    if (!included.length) {
      showToast('Include at least one Kahoot! question before exporting.');
      return;
    }

    // Official Kahoot! Quiz Spreadsheet Template layout (headers on row 8, questions starting row 9)
    const aoa = [
      ['', 'Quiz template'],
      ['', 'Add questions, at least two answer alternatives, time limit and choose correct answers (at least one). Have fun creating your awesome quiz!'],
      ['', 'Remember: questions have a limit of 120 characters and answers can have 75 characters max.'],
      ['', 'If several answers are correct, separate them with a comma.'],
      ['', `Generated by OmniHub Audit Support — ${state.meta.branch || 'Branch'} (${formatDateDisplay(state.meta.auditDate)})`],
      ['', ''],
      ['', ''],
      [
        '',
        'Question - max 120 characters',
        'Answer 1 - max 75 characters',
        'Answer 2 - max 75 characters',
        'Answer 3 - max 75 characters',
        'Answer 4 - max 75 characters',
        'Time limit (sec) – 5, 10, 20, 30, 60, 90, 120, or 240 secs',
        'Correct answer(s) - choose at least one'
      ]
    ];

    included.forEach((item, idx) => {
      aoa.push([
        idx + 1,
        item.question,
        item.options[0] || '',
        item.options[1] || '',
        item.options[2] || '',
        item.options[3] || '',
        Number(item.time_limit_seconds) || 30,
        item.correct_index + 1
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 62 },
      { wch: 38 },
      { wch: 38 },
      { wch: 38 },
      { wch: 38 },
      { wch: 18 },
      { wch: 18 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const fname = `Kahoot_${sanitizeFilename(state.meta.branch || 'Branch')}_${state.meta.auditDate || todayISO()}.xlsx`;
    XLSX.writeFile(wb, fname);
    showToast(`Downloaded ${fname}`);
  }

  function exportSummaryCsv() {
    const people = getAllPeople();
    if (!people.length) return;
    const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Role', 'Name', 'Title', 'Findings Reviewed', 'OBS', 'RKE/RB', 'Questions Total', 'Answered', 'Correct', 'Incorrect', 'Pending', 'Score %']
    ];
    people.forEach((p) => {
      const s = getPersonStats(p);
      rows.push([
        p.role === 'exec' ? 'Sales Executive' : 'Supervisor',
        p.name,
        p.title,
        p.findings.length,
        s.obsCount,
        s.rkeCount,
        s.total,
        s.answered,
        s.correct,
        s.incorrect,
        s.pending,
        s.pct !== null ? `${s.pct}%` : ''
      ]);
    });

    const openingRows = [];
    OPENING_QUESTIONS.forEach((oq, idx) => {
      people.forEach((p) => {
        const txt = getOpeningResponse(p.key, oq.id).trim();
        if (txt) {
          openingRows.push([
            `Opening ${idx + 1}`,
            oq.question,
            p.role === 'exec' ? 'Sales Executive' : p.title,
            p.name,
            txt
          ]);
        }
      });
    });

    if (openingRows.length) {
      rows.push([]);
      rows.push(['Opening Questions — Branch Feedback']);
      rows.push(['Question #', 'Opening Question', 'Role', 'Team Member', 'Free-Form Response']);
      openingRows.forEach((r) => rows.push(r));
    }

    const csv = rows.map((r) => r.map(csvEsc).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Debrief_Summary_${sanitizeFilename(state.meta.branch || 'Branch')}_${state.meta.auditDate || todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Summary CSV downloaded.');
  }

  async function copyKahootText() {
    const included = state.kahoot.items.filter((k) => k.included);
    if (!included.length) {
      showToast('No Kahoot! questions selected.');
      return;
    }
    const showAns = state.kahoot.showAnswers !== false;
    const lines = [
      `Branch Kahoot! Quiz — ${state.meta.branch || 'Branch'} (${formatDateDisplay(state.meta.auditDate)})`,
      ''
    ];
    included.forEach((item, idx) => {
      lines.push(`Q${idx + 1} [${item.qid}] (${item.time_limit_seconds}s): ${item.question}`);
      item.options.forEach((opt, oi) => {
        const mark = showAns && oi === item.correct_index ? ' ✓' : '';
        lines.push(`   ${oi + 1}. ${opt}${mark}`);
      });
      lines.push('');
    });

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('Kahoot! quiz copied to clipboard.');
    } catch {
      showToast('Could not copy automatically — use Print or Export .xlsx instead.');
    }
  }

  // =========================================================================
  // ACTIONS & EVENT HANDLERS
  // =========================================================================
  function parseAndApplyRawText(rawText) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) {
      showToast('Paste an audit table or upload a CSV/XLSX file first.');
      return;
    }
    const delimiter = detectDelimiter(trimmed);
    const rows = parseDelimited(trimmed, delimiter);
    const findings = rowsToFindings(rows);
    if (!findings.length) {
      showToast('No valid audit rows were found in the input.');
      return;
    }

    state.rawInput = rawText;
    state.findings = findings;
    state.responses = {};
    state.openingResponses = {};
    state.activePersonKey = null;
    state.kahoot.items = [];
    syncKahootFromAudit(false);
    saveState();
    renderAll();
    showToast(`Parsed ${findings.length} finding${findings.length === 1 ? '' : 's'} across ${getExecutivesList().length} sales executive${getExecutivesList().length === 1 ? '' : 's'}.`);
  }

  function handleUploadedTableFile(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    const sheetPicker = document.getElementById('sheet-picker-row');

    if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
      uploadedWorkbook = null;
      sheetPicker.hidden = true;
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = String(e.target.result || '');
        document.getElementById('paste-input').value = text;
        parseAndApplyRawText(text);
      };
      reader.readAsText(file);
      return;
    }

    if (typeof XLSX === 'undefined') {
      showToast('SheetJS library did not load — paste from Excel instead.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        uploadedWorkbook = wb;
        const select = document.getElementById('sheet-select');
        select.innerHTML = wb.SheetNames.map((n) => `<option value="${escHtml(n)}">${escHtml(n)}</option>`).join('');
        sheetPicker.hidden = wb.SheetNames.length <= 1;
        parseWorkbookSheet(wb.SheetNames[0]);
      } catch (err) {
        showToast(`Could not read spreadsheet: ${err.message}`);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function parseWorkbookSheet(sheetName) {
    if (!uploadedWorkbook || !uploadedWorkbook.Sheets[sheetName]) return;
    const sheet = uploadedWorkbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    const findings = rowsToFindings(rows);
    if (!findings.length) {
      showToast(`No valid audit rows found on sheet "${sheetName}".`);
      return;
    }

    // Also render a clean TSV preview in the textarea so the user can inspect what was imported
    const previewTsv = rows
      .filter((r) => r.some((c) => String(c || '').trim() !== ''))
      .map((r) => r.map((c) => String(c ?? '').replace(/\r?\n/g, ' ')).join('\t'))
      .join('\n');

    state.rawInput = previewTsv;
    document.getElementById('paste-input').value = previewTsv;
    state.findings = findings;
    state.responses = {};
    state.openingResponses = {};
    state.activePersonKey = null;
    state.kahoot.items = [];
    syncKahootFromAudit(false);
    saveState();
    renderAll();
    showToast(`Imported ${findings.length} findings from "${sheetName}".`);
  }

  function bindEvents() {
    // Top step tabs
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeView = btn.dataset.view;
        if (state.activeView === 'kahoot') syncKahootFromAudit(false);
        saveState();
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    // Empty-state jump buttons
    document.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeView = btn.dataset.jump;
        saveState();
        renderAll();
      });
    });

    // Metadata fields
    document.getElementById('meta-branch').addEventListener('input', (e) => {
      state.meta.branch = e.target.value;
      saveState();
    });
    document.getElementById('meta-date').addEventListener('input', (e) => {
      state.meta.auditDate = e.target.value;
      saveState();
    });
    document.getElementById('meta-auditor').addEventListener('input', (e) => {
      state.meta.auditor = e.target.value;
      saveState();
    });

    // Supervisors editor
    document.getElementById('btn-add-supervisor').addEventListener('click', () => {
      const nextNum = state.supervisors.length + 1;
      state.supervisors.push({
        id: `sup-${Date.now()}-${nextNum}`,
        name: `Supervisor ${nextNum}`,
        title: 'Supervisor'
      });
      saveState();
      renderImportView();
      renderNavAndBadges();
    });

    document.getElementById('supervisors-list').addEventListener('input', (e) => {
      const row = e.target.closest('.supervisor-row');
      if (!row) return;
      const sup = state.supervisors.find((s) => s.id === row.dataset.supId);
      if (!sup) return;
      if (e.target.classList.contains('sup-name-input')) sup.name = e.target.value;
      if (e.target.classList.contains('sup-title-input')) sup.title = e.target.value;
      saveState();
    });

    document.getElementById('supervisors-list').addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-remove-sup');
      if (!btn || state.supervisors.length <= 1) return;
      const row = btn.closest('.supervisor-row');
      const supId = row.dataset.supId;
      state.supervisors = state.supervisors.filter((s) => s.id !== supId);
      delete state.responses[`sup:${supId}`];
      if (state.openingResponses) delete state.openingResponses[`sup:${supId}`];
      saveState();
      renderImportView();
      renderNavAndBadges();
    });

    // Load Sample Table buttons
    const loadSample = () => {
      document.getElementById('paste-input').value = SAMPLE_TSV;
      if (!state.meta.branch) state.meta.branch = 'Sample Dealership Branch';
      parseAndApplyRawText(SAMPLE_TSV);
      state.activeView = 'import';
      saveState();
      renderAll();
    };
    document.getElementById('btn-load-sample').addEventListener('click', loadSample);
    document.getElementById('btn-empty-load-sample').addEventListener('click', loadSample);

    // Parse & Clear paste
    document.getElementById('btn-parse-paste').addEventListener('click', () => {
      parseAndApplyRawText(document.getElementById('paste-input').value);
    });
    document.getElementById('btn-clear-paste').addEventListener('click', () => {
      document.getElementById('paste-input').value = '';
      state.rawInput = '';
      saveState();
    });

    // Upload CSV/XLSX + drag & drop
    const tableFileInput = document.getElementById('table-file-input');
    document.getElementById('btn-upload-table').addEventListener('click', () => tableFileInput.click());
    tableFileInput.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleUploadedTableFile(e.target.files[0]);
      e.target.value = '';
    });

    document.getElementById('btn-parse-sheet').addEventListener('click', () => {
      const name = document.getElementById('sheet-select').value;
      parseWorkbookSheet(name);
    });

    const dropZone = document.getElementById('drop-zone');
    ['dragenter', 'dragover'].forEach((ev) => {
      dropZone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropZone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      dropZone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropZone.classList.remove('is-dragover');
      });
    });
    dropZone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleUploadedTableFile(file);
    });

    // Manual/replace question bank JSON
    const loadBankFromFile = (file) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const json = JSON.parse(ev.target.result);
          setQuestionBank(json, file.name);
          showToast(`Loaded ${json.questions.length} questions from ${file.name}.`);
        } catch (err) {
          showToast(`Invalid JSON file: ${err.message}`);
        }
      };
      reader.readAsText(file);
    };

    const bankInput = document.getElementById('bank-file-input');
    const bankReplaceInput = document.getElementById('bank-replace-input');
    document.getElementById('btn-load-bank-manual').addEventListener('click', () => bankInput.click());
    document.getElementById('btn-replace-bank').addEventListener('click', () => bankReplaceInput.click());
    bankInput.addEventListener('change', (e) => { loadBankFromFile(e.target.files?.[0]); e.target.value = ''; });
    bankReplaceInput.addEventListener('change', (e) => { loadBankFromFile(e.target.files?.[0]); e.target.value = ''; });

    // Mapping table interactions
    const mappingTbody = document.getElementById('mapping-tbody');
    mappingTbody.addEventListener('change', (e) => {
      const fid = e.target.dataset.findingId;
      const finding = state.findings.find((f) => f.id === fid);
      if (!finding) return;

      if (e.target.classList.contains('finding-include-chk')) {
        finding.included = e.target.checked;
        syncKahootFromAudit(false);
        saveState();
        renderImportView();
        renderNavAndBadges();
      } else if (e.target.classList.contains('map-q-select')) {
        const slot = Number(e.target.dataset.slot);
        finding.questionIds[slot] = e.target.value;
        // Deduplicate slots on same row
        finding.questionIds = Array.from(new Set(finding.questionIds.filter(Boolean)));
        finding.confidence = 'manual';
        syncKahootFromAudit(false);
        saveState();
        renderImportView();
        renderNavAndBadges();
      }
    });

    mappingTbody.addEventListener('click', (e) => {
      const addBtn = e.target.closest('.btn-add-qslot');
      if (addBtn) {
        const finding = state.findings.find((f) => f.id === addBtn.dataset.findingId);
        if (!finding || !questionBank) return;
        const nextCandidate = (finding.suggestions || []).find((id) => !finding.questionIds.includes(id))
          || questionBank.questions.find((q) => !finding.questionIds.includes(q.question_id))?.question_id;
        if (nextCandidate) {
          finding.questionIds.push(nextCandidate);
          finding.confidence = 'manual';
          syncKahootFromAudit(false);
          saveState();
          renderImportView();
          renderNavAndBadges();
        }
        return;
      }

      const remBtn = e.target.closest('.btn-remove-qslot');
      if (remBtn) {
        const finding = state.findings.find((f) => f.id === remBtn.dataset.findingId);
        const slot = Number(remBtn.dataset.slot);
        if (!finding) return;
        finding.questionIds.splice(slot, 1);
        syncKahootFromAudit(false);
        saveState();
        renderImportView();
        renderNavAndBadges();
      }
    });

    document.getElementById('btn-remap-all').addEventListener('click', () => {
      state.findings.forEach((f) => {
        const m = autoMapFinding(f);
        f.questionIds = m.primary ? [m.primary] : [];
        f.confidence = m.confidence;
        f.suggestions = m.suggestions;
      });
      syncKahootFromAudit(false);
      saveState();
      renderImportView();
      renderNavAndBadges();
      showToast('Re-ran smart auto-mapping on all findings.');
    });

    const goToView = (view) => {
      state.activeView = view;
      saveState();
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const goReport = () => goToView('report');
    const goDebriefs = () => goToView('debriefs');
    document.getElementById('btn-start-report').addEventListener('click', goReport);
    document.getElementById('btn-goto-report-inline').addEventListener('click', goReport);

    const reportOutcome = document.getElementById('report-outcome');
    const reportFiles = document.getElementById('report-files-checked');
    if (reportOutcome) {
      reportOutcome.addEventListener('change', () => {
        if (!state.report) state.report = { outcome: '', filesChecked: '' };
        state.report.outcome = reportOutcome.value;
        saveState();
        renderReportView();
      });
    }
    if (reportFiles) {
      reportFiles.addEventListener('input', () => {
        if (!state.report) state.report = { outcome: '', filesChecked: '' };
        state.report.filesChecked = reportFiles.value;
        saveState();
        renderReportView();
      });
    }
    const copyReportBtn = document.getElementById('btn-copy-report-html');
    if (copyReportBtn) {
      copyReportBtn.addEventListener('click', async () => {
        const src = document.getElementById('report-html-source');
        if (!src) return;
        try {
          await navigator.clipboard.writeText(src.value);
          showToast('HTML copied to clipboard');
        } catch {
          src.select();
          document.execCommand('copy');
          showToast('HTML selected – copy manually');
        }
      });
    }
    const goDebriefsFromReport = document.getElementById('btn-goto-debriefs-from-report');
    if (goDebriefsFromReport) {
      goDebriefsFromReport.addEventListener('click', goDebriefs);
    }

    // Page 3: Debriefs interactions
    document.getElementById('debriefs-layout').addEventListener('click', (e) => {
      const personBtn = e.target.closest('.person-btn');
      if (personBtn) {
        state.activePersonKey = personBtn.dataset.personKey;
        saveState();
        renderDebriefsView();
        return;
      }

      const verdictBtn = e.target.closest('.verdict-btn');
      if (verdictBtn) {
        const pKey = verdictBtn.dataset.personKey;
        const qid = verdictBtn.dataset.qid;
        const targetVerdict = verdictBtn.dataset.verdict;
        const curr = getResponse(pKey, qid).verdict;
        setResponse(pKey, qid, { verdict: curr === targetVerdict ? null : targetVerdict });
        renderDebriefsView();
        renderNavAndBadges();
      }
    });

    document.getElementById('debrief-opening-section').addEventListener('input', (e) => {
      if (!e.target.classList.contains('opening-textarea')) return;
      const pKey = e.target.dataset.personKey;
      const oqId = e.target.dataset.oqId;
      setOpeningResponse(pKey, oqId, e.target.value);
      const chip = document.getElementById('opening-progress-chip');
      if (chip) {
        chip.textContent = `${countOpeningResponses(pKey)}/${OPENING_QUESTIONS.length} recorded`;
      }
    });

    document.getElementById('debrief-questions-list').addEventListener('input', (e) => {
      if (!e.target.classList.contains('debrief-notes-input')) return;
      setResponse(e.target.dataset.personKey, e.target.dataset.qid, { notes: e.target.value });
    });

    document.getElementById('toggle-hide-answers').addEventListener('change', (e) => {
      state.hideAnswers = e.target.checked;
      saveState();
      renderDebriefsView();
    });

    document.getElementById('btn-print-person-pdf').addEventListener('click', () => {
      if (state.activePersonKey) printPersonPdf(state.activePersonKey);
    });

    document.getElementById('btn-next-person').addEventListener('click', () => {
      const allPeople = getAllPeople();
      const idx = allPeople.findIndex((p) => p.key === state.activePersonKey);
      if (idx >= 0 && idx < allPeople.length - 1) {
        state.activePersonKey = allPeople[idx + 1].key;
        saveState();
        renderDebriefsView();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        state.activeView = 'summary';
        saveState();
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    // Page 4: Summary actions
    document.getElementById('view-summary').addEventListener('click', (e) => {
      const openBtn = e.target.closest('.btn-open-debrief');
      if (openBtn) {
        state.activePersonKey = openBtn.dataset.personKey;
        state.activeView = 'debriefs';
        saveState();
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const pdfBtn = e.target.closest('.btn-print-row-pdf');
      if (pdfBtn) {
        printPersonPdf(pdfBtn.dataset.personKey);
      }
    });

    document.getElementById('btn-export-summary-csv').addEventListener('click', exportSummaryCsv);
    document.getElementById('btn-print-summary-pdf').addEventListener('click', printSummaryPdf);

    // Page 5: Kahoot actions
    document.getElementById('toggle-kahoot-answers').addEventListener('change', (e) => {
      state.kahoot.showAnswers = e.target.checked;
      saveState();
      renderKahootView();
    });

    document.getElementById('btn-sync-kahoot').addEventListener('click', () => {
      syncKahootFromAudit(true);
      renderKahootView();
      renderNavAndBadges();
    });

    document.getElementById('btn-add-kahoot-extra').addEventListener('click', () => {
      const qid = document.getElementById('kahoot-extra-select').value;
      if (!qid) return;
      const item = makeKahootItemFromBank(qid, true);
      if (item) {
        state.kahoot.items.push(item);
        saveState();
        renderKahootView();
        renderNavAndBadges();
        showToast(`Added ${qid} to branch Kahoot! quiz.`);
      }
    });

    const kahootList = document.getElementById('kahoot-list');
    kahootList.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.kIdx);
      const item = state.kahoot.items[idx];
      if (!item) return;

      if (e.target.classList.contains('kahoot-q-input')) {
        item.question = e.target.value;
        saveState();
        // Update live counter without losing input focus
        const wrap = e.target.closest('.kahoot-question-input-wrap');
        const counter = wrap?.querySelector('.char-row span:last-child');
        if (counter) {
          counter.textContent = `${item.question.length}/${KAHOOT_Q_LIMIT} chars`;
          counter.classList.toggle('char-over', item.question.length > KAHOOT_Q_LIMIT);
        }
      } else if (e.target.classList.contains('kahoot-opt-input')) {
        const optIdx = Number(e.target.dataset.optIdx);
        item.options[optIdx] = e.target.value;
        saveState();
        const optWrap = e.target.closest('.kahoot-opt');
        const counter = optWrap?.querySelector('.kahoot-opt-head span:last-child');
        if (counter) {
          counter.textContent = `${item.options[optIdx].length}/${KAHOOT_OPT_LIMIT}`;
          counter.classList.toggle('char-over', item.options[optIdx].length > KAHOOT_OPT_LIMIT);
        }
      }
    });

    kahootList.addEventListener('change', (e) => {
      const idx = Number(e.target.dataset.kIdx);
      const item = state.kahoot.items[idx];
      if (!item) return;

      if (e.target.classList.contains('kahoot-include-chk')) {
        item.included = e.target.checked;
        saveState();
        renderKahootView();
        renderNavAndBadges();
      } else if (e.target.classList.contains('kahoot-correct-select')) {
        item.correct_index = Number(e.target.value);
        saveState();
        renderKahootView();
      } else if (e.target.classList.contains('kahoot-time-select')) {
        item.time_limit_seconds = Number(e.target.value);
        saveState();
      }
    });

    kahootList.addEventListener('click', (e) => {
      const upBtn = e.target.closest('.btn-k-up');
      if (upBtn) {
        const idx = Number(upBtn.dataset.kIdx);
        if (idx > 0) {
          const arr = state.kahoot.items;
          [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
          saveState();
          renderKahootView();
        }
        return;
      }

      const downBtn = e.target.closest('.btn-k-down');
      if (downBtn) {
        const idx = Number(downBtn.dataset.kIdx);
        const arr = state.kahoot.items;
        if (idx < arr.length - 1) {
          [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
          saveState();
          renderKahootView();
        }
        return;
      }

      const resetBtn = e.target.closest('.btn-k-reset');
      if (resetBtn) {
        const idx = Number(resetBtn.dataset.kIdx);
        const item = state.kahoot.items[idx];
        const fresh = makeKahootItemFromBank(item.qid, item.isExtra);
        if (fresh) {
          state.kahoot.items[idx] = { ...fresh, included: item.included };
          saveState();
          renderKahootView();
          showToast(`Reset ${item.qid} to default bank wording.`);
        }
        return;
      }

      const remBtn = e.target.closest('.btn-k-remove');
      if (remBtn) {
        const idx = Number(remBtn.dataset.kIdx);
        state.kahoot.items.splice(idx, 1);
        saveState();
        renderKahootView();
        renderNavAndBadges();
      }
    });

    document.getElementById('btn-copy-kahoot').addEventListener('click', copyKahootText);
    document.getElementById('btn-print-kahoot').addEventListener('click', printKahootSheet);
    document.getElementById('btn-export-kahoot-xlsx').addEventListener('click', exportKahootXlsx);

    // Session backup / restore / reset
    document.getElementById('btn-export-session').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AuditSupport_Session_${sanitizeFilename(state.meta.branch || 'Branch')}_${state.meta.auditDate || todayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Session backup JSON downloaded.');
    });

    const sessionInput = document.getElementById('session-file-input');
    document.getElementById('btn-import-session').addEventListener('click', () => sessionInput.click());
    sessionInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (!parsed || !Array.isArray(parsed.findings)) throw new Error('Not a valid Audit Support session file.');
          const def = createDefaultState();
          state = {
            ...def,
            ...parsed,
            meta: { ...def.meta, ...(parsed.meta || {}) },
            supervisors: Array.isArray(parsed.supervisors) && parsed.supervisors.length ? parsed.supervisors : def.supervisors,
            findings: Array.isArray(parsed.findings) ? parsed.findings : [],
            responses: parsed.responses && typeof parsed.responses === 'object' ? parsed.responses : {},
            openingResponses: parsed.openingResponses && typeof parsed.openingResponses === 'object' ? parsed.openingResponses : {},
            kahoot: {
              showAnswers: parsed.kahoot?.showAnswers !== false,
              items: Array.isArray(parsed.kahoot?.items) ? parsed.kahoot.items : []
            },
            report: { ...def.report, ...(parsed.report || {}) }
          };
          saveState();
          renderAll();
          showToast('Session restored.');
        } catch (err) {
          showToast(`Could not restore session: ${err.message}`);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('btn-reset-audit').addEventListener('click', () => {
      const confirmed = window.confirm(
        'Reset this audit session? This will permanently clear the parsed table, all recorded debrief answers, notes, and Kahoot! customisations from this browser.'
      );
      if (!confirmed) return;
      localStorage.removeItem(STORAGE_KEY);
      uploadedWorkbook = null;
      document.getElementById('sheet-picker-row').hidden = true;
      state = createDefaultState();
      saveState();
      renderAll();
      showToast('Audit session cleared.');
    });
  }

  // =========================================================================
  // BOOT
  // =========================================================================
  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    renderAll();
    initQuestionBank();
  });
})();
