(() => {
  const STORAGE_KEY = 'minutes_app_draft_v4';
  const LEGACY_DRAFTS_V1_KEY = 'minutes_app_drafts_by_type_v1';
  const DRAFTS_BY_TYPE_KEY = 'minutes_app_drafts_by_type_v2';
  const SETTINGS_STORAGE_KEY = 'minutes_app_user_settings_v1';

  const getTodayISO = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  // 작성일 기준 학년도/학기 자동 계산 (3~8월: 1학기, 9~12월: 2학기, 1~2월: 전년도 2학기)
  const getSchoolTermDefaults = (isoDate) => {
    const base = isoDate ? new Date(isoDate) : new Date();
    const year = isNaN(base.getTime()) ? new Date().getFullYear() : base.getFullYear();
    const month = isNaN(base.getTime()) ? new Date().getMonth() + 1 : base.getMonth() + 1;
    if (month <= 2) {
      return { schoolYear: String(year - 1), semester: '2' };
    }
    if (month <= 8) {
      return { schoolYear: String(year), semester: '1' };
    }
    return { schoolYear: String(year), semester: '2' };
  };

  const formatSubjectWithGwa = (raw) => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return '';
    if (trimmed.includes(',')) return trimmed;
    return trimmed.endsWith('과') ? trimmed : `${trimmed}과`;
  };

  const buildDocTitle = (s) => {
    if (s.docType === 'custom') return s.docTitle || '';
    if (s.docType === '학교교육과정위원회 회의록') {
      const roundNum = String(s.meetingRound || '1').trim();
      const line1 = [s.schoolYear ? `${s.schoolYear}학년도` : '', roundNum ? `제${roundNum}회` : '']
        .filter(Boolean)
        .join(' ');
      return [line1, '학교교육과정위원회 회의록'].filter(Boolean).join('\n');
    }
    const termParts = [];
    if (s.schoolYear) termParts.push(`${s.schoolYear}학년도`);
    if (s.semester && s.docType !== '선택과목 개설 논의 협의록') {
      termParts.push(`${s.semester}학기`);
    }
    const termLine = termParts.join(' ');

    const subj = formatSubjectWithGwa(s.subjectName);
    const titlePart = s.docType || '';
    const bodyLine = subj ? (titlePart ? `${titlePart} (${subj})` : `(${subj})`) : titlePart;

    return [termLine, bodyLine].filter(Boolean).join('\n');
  };

  const extractOrgNameFromTitle = (title) => {
    const trimmed = String(title || '').trim();
    if (!trimmed) return '';
    const tokens = trimmed.split(/\s+/);
    const schoolToken = tokens.find((t) => t.endsWith('학교'));
    return schoolToken || tokens[0] || '';
  };

  const DEFAULT_AUTOFILL_CONFIG = {
    applyMode: 'consult_only',
    minCountThreshold: 3,
    consultOpenText: '진로와 관련 있거나 관심 있는 학생들이 선택하여 개설하기로 협의함.',
    closeToOpenText: '진로와 관련된 학생들이 신청하였으므로 개설하기로 협의함.',
    closeText: '선택한 인원이 개설 기준 인원 이하이므로 폐강하기로 협의함.',
  };

  const DOC_FONT_MAP = {
    malgun: "'Malgun Gothic', '맑은 고딕', 'Pretendard', sans-serif",
    pretendard: "'Pretendard', 'Malgun Gothic', sans-serif",
    'noto-sans': "'Noto Sans KR', 'Malgun Gothic', sans-serif",
    'ibm-plex': "'IBM Plex Sans KR', 'Malgun Gothic', sans-serif",
    'gothic-a1': "'Gothic A1', 'Malgun Gothic', sans-serif",
    'nanum-gothic': "'Nanum Gothic', 'Malgun Gothic', sans-serif",
    'gowun-dodum': "'Gowun Dodum', 'Malgun Gothic', sans-serif",
    'noto-serif': "'Noto Serif KR', 'Nanum Myeongjo', serif",
    'nanum-myeongjo': "'Nanum Myeongjo', 'Noto Serif KR', serif",
    'gowun-batang': "'Gowun Batang', 'Nanum Myeongjo', serif",
    hahmlet: "'Hahmlet', 'Nanum Myeongjo', serif",
  };

  const DEFAULT_APPROVAL_ROLE_OPTIONS = ['담당', '부장', '교감', '교장'];

  const DEFAULT_COMMITTEE_MEMBERS = [
    '교장',
    '교감',
    '교무부장',
    '연구부장',
    '학생부장',
    '기숙사체육부장',
    '직업교육부장',
    '진로정보부장',
    '교육과정계',
  ];

  let autoFillSettingsOpen = false;
  let committeeEditMode = false;
  let approvalEditMode = false;
  let isAdminMode = false;
  const ADMIN_PASS_CODE = [48, 48, 48, 49];
  let draftStore = { activeDocType: '선택과목 개설 논의 협의록', configsByType: {}, recordsByType: {} };

  const createDefaultState = (docType = '선택과목 개설 논의 협의록') => {
    const today = getTodayISO();
    const term = getSchoolTermDefaults(today);
    const isElective = docType === '선택과목 개설 논의 협의록';
    const initial = {
      docType,
      subjectName: isElective ? '국어' : '',
      schoolYear: term.schoolYear,
      semester: term.semester,
      docTitle: '',
      appProgramTitle: '상지대관령고등학교 교과협의록 작성 프로그램',
      showApproval: true,
      approvalRoleOptions: [...DEFAULT_APPROVAL_ROLE_OPTIONS],
      approvalRoles: ['담당', '부장', '교감', '교장'],
      meetingRound: '1',
      meetingDate: today,
      location: '교무실',
      attendees: isElective ? '임현희, 송용규' : '',
      electiveAgendaTopic: '',
      committeeMembers: [...DEFAULT_COMMITTEE_MEMBERS],
      selectedCommitteeMembers: [],
      committeeAgendaTopic: '',
      committeeDialogues: [],
      agendas: [],
      electiveFileName: '',
      electiveRows: [],
      selectedSubjectGroups: [],
      useElectiveTemplate: isElective,
      electiveFilters: { grade: '', semester: '', openStatus: '' },
      autoFillConfig: { ...DEFAULT_AUTOFILL_CONFIG },
      mergeSameOpinion: false,
      docFont: 'pretendard',
    };
    initial.docTitle = buildDocTitle(initial);
    return initial;
  };

  const SAMPLE_ELECTIVE_ROWS = [
    {
      id: 'el-1',
      seq: '1',
      grade: '2',
      semester: '1',
      group: 'A',
      subjectGroup: '국어',
      subjectName: '화법과 작문',
      applicantCount: '42',
      openStatus: '개설 가능',
      finalDecision: '개설',
      opinion: '정상 개설 진행',
    },
    {
      id: 'el-2',
      seq: '2',
      grade: '2',
      semester: '1',
      group: 'B',
      subjectGroup: '국어',
      subjectName: '고전 읽기',
      applicantCount: '7',
      openStatus: '폐강 대상',
      finalDecision: '폐강',
      opinion: '수강 인원 미달로 폐강, 타 과목 이동 안내',
    },
    {
      id: 'el-3',
      seq: '3',
      grade: '2',
      semester: '1',
      group: 'A',
      subjectGroup: '수학',
      subjectName: '확률과 통계',
      applicantCount: '58',
      openStatus: '개설 가능',
      finalDecision: '개설',
      opinion: '2개 반 분반 운영',
    },
    {
      id: 'el-4',
      seq: '4',
      grade: '2',
      semester: '1',
      group: 'C',
      subjectGroup: '수학',
      subjectName: '기하',
      applicantCount: '11',
      openStatus: '개설 검토',
      finalDecision: '개설',
      opinion: '이공계 진학 희망 학생 수요 반영하여 개설 유지',
    },
    {
      id: 'el-5',
      seq: '5',
      grade: '2',
      semester: '1',
      group: 'B',
      subjectGroup: '과학',
      subjectName: '물리학Ⅱ',
      applicantCount: '9',
      openStatus: '폐강 대상',
      finalDecision: '개설',
      opinion: '소인수 심화과목으로 교원 수급 가능하여 개설 유지 요청',
    },
    {
      id: 'el-6',
      seq: '6',
      grade: '2',
      semester: '2',
      group: 'A',
      subjectGroup: '국어',
      subjectName: '언어와 매체',
      applicantCount: '38',
      openStatus: '개설 가능',
      finalDecision: '개설',
      opinion: '정상 개설 진행',
    },
    {
      id: 'el-7',
      seq: '7',
      grade: '3',
      semester: '1',
      group: 'A',
      subjectGroup: '수학',
      subjectName: '미적분',
      applicantCount: '44',
      openStatus: '개설 가능',
      finalDecision: '개설',
      opinion: '2개 반 운영',
    },
  ];

  const createSampleState = () => {
    const today = getTodayISO();
    const term = getSchoolTermDefaults(today);
    const sample = {
      docType: '선택과목 개설 논의 협의록',
      subjectName: '국어',
      schoolYear: term.schoolYear,
      semester: term.semester,
      docTitle: '',
      appProgramTitle: '상지대관령고등학교 교과협의록 작성 프로그램',
      showApproval: true,
      approvalRoleOptions: [...DEFAULT_APPROVAL_ROLE_OPTIONS],
      approvalRoles: ['담당', '부장', '교감', '교장'],
      meetingRound: '1',
      meetingDate: today,
      location: '교무실',
      attendees: '임현희, 송용규',
      agendas: [
        {
          id: 'sample-1',
          topic: '',
          content: '',
          decision: '',
        },
      ],
      electiveFileName: '샘플_선택과목_수강신청_현황.xlsx',
      electiveRows: JSON.parse(JSON.stringify(SAMPLE_ELECTIVE_ROWS)),
      selectedSubjectGroups: ['국어', '수학', '과학'],
      useElectiveTemplate: true,
      electiveFilters: { grade: '', semester: '', openStatus: '' },
      autoFillConfig: { ...DEFAULT_AUTOFILL_CONFIG },
      mergeSameOpinion: false,
      docFont: 'pretendard',
    };
    sample.docTitle = buildDocTitle(sample);
    return sample;
  };

  let state = loadState();
  let currentZoom = 0.8;

  // DOM 요소 캐싱
  const el = {
    docType: document.getElementById('docType'),
    dateRecordSelect: document.getElementById('dateRecordSelect'),
    inputNewDateRecord: document.getElementById('inputNewDateRecord'),
    btnAddNewDateRecord: document.getElementById('btnAddNewDateRecord'),
    btnDeleteDateRecord: document.getElementById('btnDeleteDateRecord'),
    schoolYear: document.getElementById('schoolYear'),
    semesterGroup: document.getElementById('semesterGroup'),
    semester: document.getElementById('semester'),
    meetingRoundGroup: document.getElementById('meetingRoundGroup'),
    meetingRound: document.getElementById('meetingRound'),
    btnToggleApprovalPanel: document.getElementById('btnToggleApprovalPanel'),
    approvalSettingsPanel: document.getElementById('approvalSettingsPanel'),
    btnToggleAllApproval: document.getElementById('btnToggleAllApproval'),
    approvalRolesGroup: document.getElementById('approvalRolesGroup'),
    btnEditApprovalRoles: document.getElementById('btnEditApprovalRoles'),
    approvalRoleCheckboxes: document.getElementById('approvalRoleCheckboxes'),
    approvalEditBox: document.getElementById('approvalEditBox'),
    approvalEditList: document.getElementById('approvalEditList'),
    inputNewApprovalRole: document.getElementById('inputNewApprovalRole'),
    btnAddApprovalRole: document.getElementById('btnAddApprovalRole'),
    btnResetApprovalRoles: document.getElementById('btnResetApprovalRoles'),
    btnDoneApprovalEdit: document.getElementById('btnDoneApprovalEdit'),
    meetingDate: document.getElementById('meetingDate'),
    location: document.getElementById('location'),
    attendees: document.getElementById('attendees'),
    attendeeCountBadge: document.getElementById('attendeeCountBadge'),
    standardAttendeesWrap: document.getElementById('standardAttendeesWrap'),
    committeeAttendeesWrap: document.getElementById('committeeAttendeesWrap'),
    committeeCountBadge: document.getElementById('committeeCountBadge'),
    btnToggleAllCommittee: document.getElementById('btnToggleAllCommittee'),
    btnEditCommitteeMembers: document.getElementById('btnEditCommitteeMembers'),
    committeeMemberCheckboxes: document.getElementById('committeeMemberCheckboxes'),
    committeeEditBox: document.getElementById('committeeEditBox'),
    committeeEditList: document.getElementById('committeeEditList'),
    inputNewCommitteeMember: document.getElementById('inputNewCommitteeMember'),
    btnAddCommitteeMember: document.getElementById('btnAddCommitteeMember'),
    btnResetCommitteeMembers: document.getElementById('btnResetCommitteeMembers'),
    btnDoneCommitteeEdit: document.getElementById('btnDoneCommitteeEdit'),
    committeeDialogueWrap: document.getElementById('committeeDialogueWrap'),
    committeeAgendaTopic: document.getElementById('committeeAgendaTopic'),
    btnConfirmCommitteeAgenda: document.getElementById('btnConfirmCommitteeAgenda'),
    committeeDialogueList: document.getElementById('committeeDialogueList'),
    btnAddDialogue: document.getElementById('btnAddDialogue'),
    agendaSectionHeading: document.getElementById('agendaSectionHeading'),
    agendaGuideBlue: document.getElementById('agendaGuideBlue'),
    agendaCardHeaderActions: document.getElementById('agendaCardHeaderActions'),
    btnModeStandard: document.getElementById('btnModeStandard'),
    btnModeElective: document.getElementById('btnModeElective'),
    standardAgendaWrap: document.getElementById('standardAgendaWrap'),
    agendaList: document.getElementById('agendaList'),
    btnAddAgenda: document.getElementById('btnAddAgenda'),

    // 선택과목 개설 논의용 UI
    electiveSectionWrap: document.getElementById('electiveSectionWrap'),
    electiveAgendaTopic: document.getElementById('electiveAgendaTopic'),
    electiveUploadBox: document.getElementById('electiveUploadBox'),
    inputElectiveExcel: document.getElementById('inputElectiveExcel'),
    electiveFileStatus: document.getElementById('electiveFileStatus'),
    subjectGroupFilterBox: document.getElementById('subjectGroupFilterBox'),
    electiveStatusFilterPills: document.getElementById('electiveStatusFilterPills'),
    subjectGroupCheckboxes: document.getElementById('subjectGroupCheckboxes'),
    btnToggleAllGroups: document.getElementById('btnToggleAllGroups'),
    electiveRowsEditor: document.getElementById('electiveRowsEditor'),

    calendarButtons: document.querySelectorAll('.btn-calendar-icon'),

    // 미리보기 요소
    pvDocTitle: document.getElementById('pvDocTitle'),
    pvApprovalTable: document.getElementById('pvApprovalTable'),
    pvDate: document.getElementById('pvDate'),
    pvLocation: document.getElementById('pvLocation'),
    pvAttendees: document.getElementById('pvAttendees'),
    pvAgendaSummary: document.getElementById('pvAgendaSummary'),
    pvAgendaSectionTitle: document.getElementById('pvAgendaSectionTitle'),
    pvStandardAgendaTable: document.getElementById('pvStandardAgendaTable'),
    pvAgendaBody: document.getElementById('pvAgendaBody'),
    pvElectiveTablesWrap: document.getElementById('pvElectiveTablesWrap'),
    pvCommitteeDialogueBox: document.getElementById('pvCommitteeDialogueBox'),
    pvPaginatedContainer: document.getElementById('pvPaginatedContainer'),
    a4Document: document.getElementById('a4Document'),

    // 컨트롤 버튼
    btnReset: document.getElementById('btnReset'),
    btnSetSaveDirectory: document.getElementById('btnSetSaveDirectory'),
    saveDirButtonText: document.getElementById('saveDirButtonText'),
    btnExportJson: document.getElementById('btnExportJson'),
    btnImportJson: document.getElementById('btnImportJson'),
    inputImportJson: document.getElementById('inputImportJson'),
    btnDownloadExcel: document.getElementById('btnDownloadExcel'),
    btnToggleAdminMode: document.getElementById('btnToggleAdminMode'),
    adminPasswordModal: document.getElementById('adminPasswordModal'),
    inputAdminPassword: document.getElementById('inputAdminPassword'),
    adminPasswordError: document.getElementById('adminPasswordError'),
    btnCancelAdminPassword: document.getElementById('btnCancelAdminPassword'),
    btnSubmitAdminPassword: document.getElementById('btnSubmitAdminPassword'),
    btnPrint: document.getElementById('btnPrint'),
    docFontSelect: document.getElementById('docFontSelect'),
    previewModeLabel: document.getElementById('previewModeLabel'),
    a4SheetWrapper: document.getElementById('a4SheetWrapper'),
    zoomButtons: document.querySelectorAll('.btn-zoom'),
    toast: document.getElementById('toast'),
  };

  function isElectiveMode() {
    return state.docType === '선택과목 개설 논의 협의록';
  }

  function isCommitteeDocType() {
    return state.docType === '학교교육과정위원회 회의록';
  }

  function buildCommitteeOpeningText(s = state) {
    const roundNum = String(s.meetingRound || '1').trim();
    const topic = (s.committeeAgendaTopic || '').trim() || '안건명';
    return `지금부터 제${roundNum}회 학교교육과정위원회 회의를 시작하겠습니다. 안건은 '${topic}'입니다.`;
  }

  function getDefaultTypeConfig() {
    return {
      showApproval: true,
      approvalRoleOptions: [...DEFAULT_APPROVAL_ROLE_OPTIONS],
      approvalRoles: ['담당', '부장', '교감', '교장'],
      committeeMembers: [...DEFAULT_COMMITTEE_MEMBERS],
    };
  }

  function getTypeConfig(docType) {
    const t = docType || '선택과목 개설 논의 협의록';
    if (!draftStore.configsByType || typeof draftStore.configsByType !== 'object') {
      draftStore.configsByType = {};
    }
    const existing = draftStore.configsByType[t];
    const def = getDefaultTypeConfig();
    if (!existing || typeof existing !== 'object') {
      draftStore.configsByType[t] = def;
      return def;
    }
    return {
      showApproval: existing.showApproval !== undefined ? existing.showApproval : def.showApproval,
      approvalRoleOptions:
        Array.isArray(existing.approvalRoleOptions) && existing.approvalRoleOptions.length > 0
          ? existing.approvalRoleOptions
          : def.approvalRoleOptions,
      approvalRoles: Array.isArray(existing.approvalRoles) ? existing.approvalRoles : def.approvalRoles,
      committeeMembers:
        Array.isArray(existing.committeeMembers) && existing.committeeMembers.length > 0
          ? existing.committeeMembers
          : def.committeeMembers,
    };
  }

  function saveTypeConfig(docType = state.docType) {
    const t = docType || '선택과목 개설 논의 협의록';
    if (!draftStore.configsByType || typeof draftStore.configsByType !== 'object') {
      draftStore.configsByType = {};
    }
    draftStore.configsByType[t] = {
      showApproval: Boolean(state.showApproval),
      approvalRoleOptions:
        Array.isArray(state.approvalRoleOptions) && state.approvalRoleOptions.length > 0
          ? [...state.approvalRoleOptions]
          : [...DEFAULT_APPROVAL_ROLE_OPTIONS],
      approvalRoles: Array.isArray(state.approvalRoles) ? [...state.approvalRoles] : [],
      committeeMembers:
        Array.isArray(state.committeeMembers) && state.committeeMembers.length > 0
          ? [...state.committeeMembers]
          : [...DEFAULT_COMMITTEE_MEMBERS],
    };
    persistDraftStore();
  }

  function getRecordAgendaLabel(rec) {
    if (!rec || typeof rec !== 'object') return '';
    if (rec.docType === '학교교육과정위원회 회의록') {
      return String(rec.committeeAgendaTopic || '').trim();
    }
    if (rec.docType === '선택과목 개설 논의 협의록') {
      const topic = String(rec.electiveAgendaTopic || '').trim();
      if (topic) return topic;
      const groups = Array.isArray(rec.selectedSubjectGroups) ? rec.selectedSubjectGroups : [];
      if (groups.length > 0) return `선택과목 (${groups.join(', ')})`;
      if (rec.electiveFileName) return rec.electiveFileName;
      return '';
    }
    if (Array.isArray(rec.agendas) && rec.agendas.length > 0) {
      return String(rec.agendas[0]?.topic || '').trim();
    }
    return '';
  }

  function ensureTypeRecords(docType) {
    const t = docType || '선택과목 개설 논의 협의록';
    if (!draftStore.recordsByType || typeof draftStore.recordsByType !== 'object') {
      draftStore.recordsByType = {};
    }
    let bucket = draftStore.recordsByType[t];
    if (!bucket || typeof bucket !== 'object' || !bucket.records || typeof bucket.records !== 'object') {
      const today = getTodayISO();
      bucket = { activeDate: today, records: {} };
      draftStore.recordsByType[t] = bucket;
    }
    const keys = Object.keys(bucket.records);
    if (keys.length === 0) {
      const d = bucket.activeDate || getTodayISO();
      bucket.activeDate = d;
      bucket.records[d] = buildStateForDocType(t, null, loadUserSettings(), d);
    } else if (!bucket.activeDate || !bucket.records[bucket.activeDate]) {
      bucket.activeDate = keys.sort((a, b) => b.localeCompare(a))[0];
    }
    return bucket;
  }

  function loadDraftStore() {
    try {
      const rawV2 = localStorage.getItem(DRAFTS_BY_TYPE_KEY);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        if (parsed && typeof parsed === 'object') {
          draftStore = {
            activeDocType: parsed.activeDocType || '선택과목 개설 논의 협의록',
            configsByType: parsed.configsByType && typeof parsed.configsByType === 'object' ? parsed.configsByType : {},
            recordsByType: parsed.recordsByType && typeof parsed.recordsByType === 'object' ? parsed.recordsByType : {},
          };
          return;
        }
      }

      // v1 또는 레거시 저장소에서 자동 마이그레이션
      const userSettings = loadUserSettings();
      const rawV1 = localStorage.getItem(LEGACY_DRAFTS_V1_KEY);
      if (rawV1) {
        const parsedV1 = JSON.parse(rawV1);
        const drafts = parsedV1?.drafts && typeof parsedV1.drafts === 'object' ? parsedV1.drafts : {};
        const configsByType = {};
        const recordsByType = {};
        Object.entries(drafts).forEach(([rawType, draft]) => {
          const normType =
            rawType === '학교교육과정 위원회 회의록' ? '학교교육과정위원회 회의록' : rawType;
          if (!draft || typeof draft !== 'object') return;
          const dateKey = draft.meetingDate || getTodayISO();
          configsByType[normType] = {
            showApproval: draft.showApproval !== undefined ? draft.showApproval : true,
            approvalRoleOptions:
              Array.isArray(draft.approvalRoleOptions) && draft.approvalRoleOptions.length > 0
                ? draft.approvalRoleOptions
                : Array.isArray(userSettings.approvalRoleOptions) && userSettings.approvalRoleOptions.length > 0
                  ? userSettings.approvalRoleOptions
                  : [...DEFAULT_APPROVAL_ROLE_OPTIONS],
            approvalRoles: Array.isArray(draft.approvalRoles)
              ? draft.approvalRoles
              : Array.isArray(userSettings.approvalRoles)
                ? userSettings.approvalRoles
                : ['담당', '부장', '교감', '교장'],
            committeeMembers:
              Array.isArray(draft.committeeMembers) && draft.committeeMembers.length > 0
                ? draft.committeeMembers
                : Array.isArray(userSettings.committeeMembers) && userSettings.committeeMembers.length > 0
                  ? userSettings.committeeMembers
                  : [...DEFAULT_COMMITTEE_MEMBERS],
          };
          recordsByType[normType] = {
            activeDate: dateKey,
            records: {
              [dateKey]: { ...draft, docType: normType, meetingDate: dateKey },
            },
          };
        });
        const activeDocType =
          parsedV1?.activeDocType === '학교교육과정 위원회 회의록'
            ? '학교교육과정위원회 회의록'
            : parsedV1?.activeDocType || '선택과목 개설 논의 협의록';
        draftStore = { activeDocType, configsByType, recordsByType };
        persistDraftStore();
        return;
      }

      const legacyRaw = localStorage.getItem(STORAGE_KEY);
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw);
        const t = legacyParsed?.docType || '선택과목 개설 논의 협의록';
        const d = legacyParsed?.meetingDate || getTodayISO();
        draftStore = {
          activeDocType: t,
          configsByType: {},
          recordsByType: { [t]: { activeDate: d, records: { [d]: legacyParsed } } },
        };
      }
    } catch {
      draftStore = { activeDocType: '선택과목 개설 논의 협의록', configsByType: {}, recordsByType: {} };
    }
  }

  function persistDraftStore() {
    try {
      localStorage.setItem(DRAFTS_BY_TYPE_KEY, JSON.stringify(draftStore));
    } catch {
      // ignore storage errors
    }
  }

  function buildStateForDocType(docType, savedDraft, userSettings, targetDate) {
    const base = createDefaultState(docType);
    const parsed = savedDraft && typeof savedDraft === 'object' ? savedDraft : {};
    const typeCfg = getTypeConfig(docType);
    const dateStr = targetDate || parsed.meetingDate || base.meetingDate;
    const term = getSchoolTermDefaults(dateStr);
    const merged = {
      ...base,
      ...userSettings,
      ...parsed,
      docType,
      meetingDate: dateStr,
      schoolYear: parsed.schoolYear || term.schoolYear,
      semester: parsed.semester || term.semester,
      // 결재란 구성 및 참석자 후보 목록은 해당 '협의록 구분'의 기본 틀을 유지
      showApproval: typeCfg.showApproval,
      approvalRoleOptions: [...typeCfg.approvalRoleOptions],
      approvalRoles: [...typeCfg.approvalRoles],
      committeeMembers: [...typeCfg.committeeMembers],
      autoFillConfig: {
        ...DEFAULT_AUTOFILL_CONFIG,
        ...(userSettings.autoFillConfig || {}),
        ...(parsed.autoFillConfig || {}),
      },
    };
    if (!parsed.docTitle) {
      merged.docTitle = buildDocTitle(merged);
    }
    if (
      docType === '선택과목 개설 논의 협의록' &&
      typeof merged.docTitle === 'string' &&
      /^\d{4}학년도\s+\d학기\s*\n\s*선택과목 개설 논의 협의록/.test(merged.docTitle)
    ) {
      merged.docTitle = buildDocTitle(merged);
    }
    return merged;
  }

  function loadUserSettings() {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore storage errors
    }
    return {};
  }

  function saveUserSettings() {
    try {
      const settings = {
        autoFillConfig: state.autoFillConfig || { ...DEFAULT_AUTOFILL_CONFIG },
        approvalRoles: state.approvalRoles,
        approvalRoleOptions: Array.isArray(state.approvalRoleOptions) && state.approvalRoleOptions.length > 0
          ? state.approvalRoleOptions
          : [...DEFAULT_APPROVAL_ROLE_OPTIONS],
        showApproval: state.showApproval,
        mergeSameOpinion: Boolean(state.mergeSameOpinion),
        docFont: state.docFont || 'pretendard',
        committeeMembers: Array.isArray(state.committeeMembers) && state.committeeMembers.length > 0
          ? state.committeeMembers
          : [...DEFAULT_COMMITTEE_MEMBERS],
      };
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }

  function loadState() {
    const userSettings = loadUserSettings();
    loadDraftStore();
    const activeType = draftStore.activeDocType || '선택과목 개설 논의 협의록';
    const bucket = ensureTypeRecords(activeType);
    const activeDate = bucket.activeDate;
    return buildStateForDocType(activeType, bucket.records[activeDate], userSettings, activeDate);
  }

  function saveState() {
    try {
      const currentType = state.docType || '선택과목 개설 논의 협의록';
      const bucket = ensureTypeRecords(currentType);
      const dateKey = bucket.activeDate || state.meetingDate || getTodayISO();
      bucket.activeDate = dateKey;
      bucket.records[dateKey] = state;
      draftStore.activeDocType = currentType;
      saveTypeConfig(currentType);
      persistDraftStore();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }

  function getDisplayWidth(str) {
    let w = 0;
    for (const ch of String(str || '')) {
      w += /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF\u4E00-\u9FFF]/.test(ch) ? 2 : 1;
    }
    return w;
  }

  function padDisplayRight(str, targetWidth) {
    const s = String(str || '');
    const w = getDisplayWidth(s);
    if (w >= targetWidth) return s;
    return s + '\u00A0'.repeat(targetWidth - w);
  }

  function renderDateRecordSelector() {
    if (!el.dateRecordSelect) return;
    const currentType = state.docType || '선택과목 개설 논의 협의록';
    const bucket = ensureTypeRecords(currentType);
    const dates = Object.keys(bucket.records).sort((a, b) => b.localeCompare(a));

    const getSingleLineTitle = (rec) => {
      const raw = (rec && rec.docTitle) || buildDocTitle(rec || state);
      return String(raw || '').replace(/\s*\n\s*/g, ' ').trim();
    };

    const maxTitleWidth =
      currentType === '학교교육과정위원회 회의록'
        ? Math.max(
            36,
            ...dates.map((d) => {
              const rec = d === bucket.activeDate ? state : bucket.records[d];
              return getDisplayWidth(getSingleLineTitle(rec)) + 2;
            })
          )
        : 0;

    const sep = '\u00A0\u00A0\u00A0|\u00A0\u00A0\u00A0';
    el.dateRecordSelect.innerHTML = dates
      .map((d) => {
        const rec = d === bucket.activeDate ? state : bucket.records[d];
        const topic = getRecordAgendaLabel(rec) || '(안건 미입력)';
        let label;
        if (currentType === '학교교육과정위원회 회의록') {
          const titlePart = padDisplayRight(getSingleLineTitle(rec), maxTitleWidth);
          label = `${padDisplayRight(d, 10)}${sep}${titlePart}${sep}${topic}`;
        } else {
          label = `${padDisplayRight(d, 10)}${sep}${topic}`;
        }
        return `<option value="${escapeHtml(d)}" ${d === bucket.activeDate ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      })
      .join('');
    if (el.inputNewDateRecord) {
      el.inputNewDateRecord.value = bucket.activeDate || getTodayISO();
    }
  }

  function switchDateRecord(nextDate) {
    const currentType = state.docType || '선택과목 개설 논의 협의록';
    const bucket = ensureTypeRecords(currentType);
    if (!nextDate || !bucket.records[nextDate]) return;
    bucket.records[bucket.activeDate] = JSON.parse(JSON.stringify(state));
    bucket.activeDate = nextDate;
    state = buildStateForDocType(currentType, bucket.records[nextDate], loadUserSettings(), nextDate);
    autoFillSettingsOpen = false;
    committeeEditMode = false;
    approvalEditMode = false;
    saveState();

    syncInputsFromState();
    updateElectiveModeUI();
    renderAgendaEditor();
    renderCommitteeDialogueEditor();
    renderElectiveEditor();
    renderPreview();
  }

  function createOrSelectDateRecord(pickedDate) {
    if (!pickedDate) return;
    const currentType = state.docType || '선택과목 개설 논의 협의록';
    const bucket = ensureTypeRecords(currentType);
    bucket.records[bucket.activeDate] = JSON.parse(JSON.stringify(state));

    if (bucket.records[pickedDate]) {
      bucket.activeDate = pickedDate;
      state = buildStateForDocType(currentType, bucket.records[pickedDate], loadUserSettings(), pickedDate);
      showToast(`${pickedDate} 기존 협의록을 불러왔습니다.`);
    } else {
      bucket.activeDate = pickedDate;
      state = buildStateForDocType(currentType, null, loadUserSettings(), pickedDate);
      bucket.records[pickedDate] = state;
      showToast(`새 날짜(${pickedDate}) 협의록을 생성했습니다.`);
    }
    autoFillSettingsOpen = false;
    committeeEditMode = false;
    approvalEditMode = false;
    saveState();

    syncInputsFromState();
    updateElectiveModeUI();
    renderAgendaEditor();
    renderCommitteeDialogueEditor();
    renderElectiveEditor();
    renderPreview();
  }

  function switchDocType(nextDocType) {
    const prevDocType = state.docType || '선택과목 개설 논의 협의록';
    if (prevDocType === nextDocType) return;
    const prevBucket = ensureTypeRecords(prevDocType);
    prevBucket.records[prevBucket.activeDate] = JSON.parse(JSON.stringify(state));
    saveTypeConfig(prevDocType);

    draftStore.activeDocType = nextDocType;
    const nextBucket = ensureTypeRecords(nextDocType);
    const nextDate = nextBucket.activeDate;
    state = buildStateForDocType(nextDocType, nextBucket.records[nextDate], loadUserSettings(), nextDate);
    autoFillSettingsOpen = false;
    committeeEditMode = false;
    approvalEditMode = false;
    saveState();

    syncInputsFromState();
    updateElectiveModeUI();
    renderAgendaEditor();
    renderCommitteeDialogueEditor();
    renderElectiveEditor();
    renderPreview();
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.toast.classList.remove('show');
    }, 2600);
  }

  function showCenterNotice(message, onClose) {
    const modal = document.getElementById('centerNoticeModal');
    const msgEl = document.getElementById('centerNoticeMessage');
    const okBtn = document.getElementById('btnCenterNoticeOk');
    if (!modal || !msgEl || !okBtn) {
      alert(message);
      if (typeof onClose === 'function') onClose();
      return;
    }

    msgEl.textContent = message;
    modal.classList.remove('hidden');
    okBtn.focus();

    const close = () => {
      modal.classList.add('hidden');
      okBtn.removeEventListener('click', close);
      modal.removeEventListener('click', onBackdropClick);
      document.removeEventListener('keydown', onKeyDown);
      if (typeof onClose === 'function') onClose();
    };

    const onBackdropClick = (e) => {
      if (e.target === modal) close();
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        close();
      }
    };

    okBtn.addEventListener('click', close);
    modal.addEventListener('click', onBackdropClick);
    document.addEventListener('keydown', onKeyDown);
  }

  function parseAttendees(raw) {
    if (!raw || !raw.trim()) return [];
    return raw
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function formatKoreanDate(isoDate, withWeekday = true) {
    if (!isoDate) return '-';
    const parts = isoDate.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
    const [y, m, d] = parts;
    const dateObj = new Date(y, m - 1, d);
    const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
    const wd = weekdays[dateObj.getDay()];
    return withWeekday ? `${y}년 ${m}월 ${d}일 (${wd})` : `${y}년 ${m}월 ${d}일`;
  }

  const SUBJECT_GROUP_ORDER = [
    '국어',
    '수학',
    '영어',
    '사회',
    '과학',
    '예술',
    '체육',
    '한문',
    '제2외국어',
    '정보',
    '기술',
    '가정',
    '기술·가정',
    '생활',
    '교양',
  ];

  function getUniqueSubjectGroups() {
    const seen = new Set();
    state.electiveRows.forEach((row) => {
      const g = (row.subjectGroup || '').trim();
      if (g) seen.add(g);
    });
    return Array.from(seen).sort((a, b) => {
      const ia = SUBJECT_GROUP_ORDER.indexOf(a);
      const ib = SUBJECT_GROUP_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, 'ko');
    });
  }

  function formatGradeSemesterLabel(grade, semester) {
    const g = String(grade || '').trim();
    const s = String(semester || '').trim();
    const gLabel = g ? (g.endsWith('학년') ? g : `${g}학년`) : '';
    const sLabel = s ? (s.endsWith('학기') ? s : `${s}학기`) : '';
    const combined = [gLabel, sLabel].filter(Boolean).join(' ');
    return combined || '학년/학기 미지정';
  }

  function getOpenStatusSortRank(openStatus) {
    const s = String(openStatus || '').trim();
    if (s.includes('협의')) return 0;
    if (s.includes('폐강') && s.includes('예정')) return 1;
    if (s.includes('폐강')) return 2;
    if (s.includes('개설') && s.includes('예정')) return 3;
    if (s.includes('개설')) return 4;
    return 5;
  }

  function groupElectiveRowsByGradeSemester(rows) {
    const map = new Map();
    rows.forEach((row) => {
      const g = String(row.grade || '').trim();
      const s = String(row.semester || '').trim();
      const key = `${g}__${s}`;
      if (!map.has(key)) {
        map.set(key, {
          grade: g,
          semester: s,
          label: formatGradeSemesterLabel(g, s),
          rows: [],
        });
      }
      map.get(key).rows.push(row);
    });

    map.forEach((group) => {
      group.rows.sort((a, b) => {
        const rankDiff = getOpenStatusSortRank(a.openStatus) - getOpenStatusSortRank(b.openStatus);
        if (rankDiff !== 0) return rankDiff;
        const hasStaffA = String(a.staffOpinion || '').trim() ? 0 : 1;
        const hasStaffB = String(b.staffOpinion || '').trim() ? 0 : 1;
        return hasStaffA - hasStaffB;
      });
    });

    return Array.from(map.values()).sort((a, b) => {
      const ga = parseInt(a.grade, 10);
      const gb = parseInt(b.grade, 10);
      if (!isNaN(ga) && !isNaN(gb) && ga !== gb) return ga - gb;
      if (a.grade !== b.grade) return a.grade.localeCompare(b.grade, 'ko');
      const sa = parseInt(a.semester, 10);
      const sb = parseInt(b.semester, 10);
      if (!isNaN(sa) && !isNaN(sb) && sa !== sb) return sa - sb;
      return a.semester.localeCompare(b.semester, 'ko');
    });
  }

  function getFilteredElectiveRows() {
    if (!state.electiveRows.length) return [];
    const selectedSet = new Set(state.selectedSubjectGroups);
    const f = state.electiveFilters || {};
    return state.electiveRows.filter((row) => {
      if (!selectedSet.has((row.subjectGroup || '').trim())) return false;
      if (f.grade && String(row.grade || '').trim() !== f.grade) return false;
      if (f.semester && String(row.semester || '').trim() !== f.semester) return false;
      if (f.openStatus && String(row.openStatus || '').trim() !== f.openStatus) return false;
      return true;
    });
  }

  function getAgendaSummaryText() {
    if (isElectiveMode()) {
      return (state.electiveAgendaTopic || '').trim() || '선택과목 개설 및 폐강 여부 협의';
    }
    if (isCommitteeDocType()) {
      return (state.committeeAgendaTopic || '').trim() || '-';
    }
    const topics = state.agendas
      .map((item, idx) => {
        const t = (item.topic || '').trim();
        return t ? `${idx + 1}. ${t}` : null;
      })
      .filter(Boolean);
    return topics.length > 0 ? topics.join('\n') : '-';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function updateElectiveModeUI() {
    const elective = isElectiveMode();
    el.standardAgendaWrap.classList.add('hidden');
    el.btnAddAgenda.classList.add('hidden');
    el.electiveSectionWrap.classList.toggle('hidden', !elective);
    if (el.agendaGuideBlue) {
      el.agendaGuideBlue.classList.toggle('hidden', !elective);
    }
    if (el.agendaCardHeaderActions) {
      el.agendaCardHeaderActions.classList.toggle('hidden', !elective);
    }
    el.btnModeStandard.classList.add('hidden');
    el.btnModeElective.classList.toggle('active', elective);
    el.btnModeElective.setAttribute('aria-selected', String(elective));
    el.agendaSectionHeading.textContent = elective
      ? '2. 협의 안건 및 내용 (선택과목 개설)'
      : '2. 협의 안건 및 내용';

    el.pvStandardAgendaTable.classList.add('hidden');
    el.pvElectiveTablesWrap.classList.toggle('hidden', !elective);
    el.pvAgendaSectionTitle.textContent = elective
      ? '▣ 선택과목 개설 및 폐강 협의 결과'
      : '▣ 협의 안건 및 내용';

    const committee = isCommitteeDocType();
    if (el.semesterGroup) el.semesterGroup.classList.toggle('hidden', committee || elective);
    if (el.meetingRoundGroup) el.meetingRoundGroup.classList.toggle('hidden', !committee);
    if (el.standardAttendeesWrap) el.standardAttendeesWrap.classList.toggle('hidden', committee);
    if (el.committeeAttendeesWrap) el.committeeAttendeesWrap.classList.toggle('hidden', !committee);
    if (el.committeeDialogueWrap) el.committeeDialogueWrap.classList.toggle('hidden', !committee);
    if (el.pvCommitteeDialogueBox) el.pvCommitteeDialogueBox.classList.toggle('hidden', !committee);
    if (committee) {
      renderCommitteeAttendees();
      renderCommitteeDialogueEditor();
    }
  }

  function getApprovalRoleOptionsList() {
    return Array.isArray(state.approvalRoleOptions) && state.approvalRoleOptions.length > 0
      ? state.approvalRoleOptions
      : [...DEFAULT_APPROVAL_ROLE_OPTIONS];
  }

  function renderApprovalRolesEditor() {
    if (!el.approvalRolesGroup) return;
    const options = getApprovalRoleOptionsList();
    state.approvalRoleOptions = options;
    const selectedSet = new Set((state.approvalRoles || []).map((r) => String(r || '').trim()).filter(Boolean));

    if (el.btnEditApprovalRoles) {
      el.btnEditApprovalRoles.classList.toggle('active', approvalEditMode);
      el.btnEditApprovalRoles.textContent = approvalEditMode ? '✓' : '✏️';
    }
    if (el.approvalRoleCheckboxes) {
      el.approvalRoleCheckboxes.classList.toggle('hidden', approvalEditMode);
      el.approvalRoleCheckboxes.innerHTML = options
        .map((role) => {
          const checked = selectedSet.has(role);
          return `
            <label class="subject-chip ${checked ? 'checked' : ''}">
              <input type="checkbox" class="approval-role-checkbox" value="${escapeHtml(role)}" ${checked ? 'checked' : ''} />
              <span>${escapeHtml(role)}</span>
            </label>
          `;
        })
        .join('');
    }
    if (el.approvalEditBox) {
      el.approvalEditBox.classList.toggle('hidden', !approvalEditMode);
    }
    if (el.approvalEditList && approvalEditMode) {
      el.approvalEditList.innerHTML = options
        .map(
          (role, idx) => `
          <div class="committee-edit-item">
            <input type="text" class="approval-edit-input" data-idx="${idx}" value="${escapeHtml(role)}" />
            <button type="button" class="btn-icon delete approval-delete-btn" data-idx="${idx}" title="삭제">✕</button>
          </div>
        `
        )
        .join('');
    }
  }

  function getCommitteeMembersList() {
    return Array.isArray(state.committeeMembers) && state.committeeMembers.length > 0
      ? state.committeeMembers
      : [...DEFAULT_COMMITTEE_MEMBERS];
  }

  function getSelectedCommitteeMembers() {
    const members = getCommitteeMembersList();
    const selectedSet = new Set(
      Array.isArray(state.selectedCommitteeMembers) ? state.selectedCommitteeMembers : []
    );
    return members.filter((m) => selectedSet.has(m));
  }

  function syncCommitteeAttendeesString() {
    const members = getCommitteeMembersList();
    const selectedSet = new Set(Array.isArray(state.selectedCommitteeMembers) ? state.selectedCommitteeMembers : []);
    const ordered = members.filter((m) => selectedSet.has(m));
    state.selectedCommitteeMembers = ordered;
    state.attendees = ordered.join(', ');
    if (el.attendees) el.attendees.value = state.attendees;
    if (el.committeeCountBadge) el.committeeCountBadge.textContent = `총 ${ordered.length}명`;
  }

  function renderCommitteeAttendees() {
    if (!el.committeeAttendeesWrap || !isCommitteeDocType()) return;
    const members = getCommitteeMembersList();
    state.committeeMembers = members;
    const selectedSet = new Set(Array.isArray(state.selectedCommitteeMembers) ? state.selectedCommitteeMembers : []);
    syncCommitteeAttendeesString();

    if (el.btnEditCommitteeMembers) {
      el.btnEditCommitteeMembers.classList.toggle('active', committeeEditMode);
      el.btnEditCommitteeMembers.textContent = committeeEditMode ? '✓' : '✏️';
    }
    if (el.committeeMemberCheckboxes) {
      el.committeeMemberCheckboxes.classList.toggle('hidden', committeeEditMode);
      el.committeeMemberCheckboxes.innerHTML = members
        .map((m) => {
          const checked = selectedSet.has(m);
          return `
            <label class="subject-chip ${checked ? 'checked' : ''}">
              <input type="checkbox" class="committee-member-checkbox" value="${escapeHtml(m)}" ${checked ? 'checked' : ''} />
              <span>${escapeHtml(m)}</span>
            </label>
          `;
        })
        .join('');
    }
    if (el.committeeEditBox) {
      el.committeeEditBox.classList.toggle('hidden', !committeeEditMode);
    }
    if (el.committeeEditList && committeeEditMode) {
      el.committeeEditList.innerHTML = members
        .map(
          (m, idx) => `
          <div class="committee-edit-item">
            <input type="text" class="committee-edit-input" data-idx="${idx}" value="${escapeHtml(m)}" />
            <button type="button" class="btn-icon delete committee-delete-btn" data-idx="${idx}" title="삭제">✕</button>
          </div>
        `
        )
        .join('');
    }
  }

  function syncAutoOpeningDialogue() {
    if (!isCommitteeDocType() || !Array.isArray(state.committeeDialogues)) return;
    const first = state.committeeDialogues[0];
    if (
      first &&
      (first.isAutoOpening ||
        (first.isAutoOpening === undefined &&
          first.speaker === '교무부장' &&
          !String(first.content || '').trim()))
    ) {
      first.isAutoOpening = true;
      first.content = buildCommitteeOpeningText();
      const firstTextarea = el.committeeDialogueList?.querySelector('.dialogue-content-input[data-idx="0"]');
      if (firstTextarea) firstTextarea.value = first.content;
    }
  }

  function renderCommitteeDialogueEditor() {
    if (!el.committeeDialogueList || !isCommitteeDocType()) return;
    if (el.committeeAgendaTopic) {
      el.committeeAgendaTopic.value = state.committeeAgendaTopic || '';
    }
    if (!Array.isArray(state.committeeDialogues)) state.committeeDialogues = [];
    const checkedMembers = getSelectedCommitteeMembers();
    const baseOptions = [...checkedMembers];
    if (!baseOptions.includes('모두')) baseOptions.push('모두');

    el.committeeDialogueList.innerHTML = state.committeeDialogues
      .map((item, idx) => {
        let speakerOptions = baseOptions;
        if (item.speaker && !speakerOptions.includes(item.speaker)) {
          speakerOptions = [item.speaker, ...speakerOptions];
        }
        const optionsMenuHtml = speakerOptions
          .map(
            (m, optIdx) =>
              `<button type="button" class="dialogue-speaker-option${optIdx === 0 ? ' active' : ''}" data-value="${escapeHtml(m)}">${escapeHtml(m)}</button>`
          )
          .join('');
        return `
          <div class="dialogue-row-card" data-idx="${idx}">
            <div class="dialogue-speaker-combobox" data-idx="${idx}">
              <div class="dialogue-speaker-input-wrap">
                <input
                  type="text"
                  class="dialogue-speaker-input"
                  data-idx="${idx}"
                  value="${escapeHtml(item.speaker || '')}"
                  placeholder="발언자 입력/선택"
                  aria-label="발언자 입력 또는 선택"
                  autocomplete="off"
                />
                <button type="button" class="dialogue-speaker-toggle" data-idx="${idx}" tabindex="-1" aria-label="발언자 목록 열기">▾</button>
              </div>
              <div class="dialogue-speaker-menu hidden" data-idx="${idx}">
                ${optionsMenuHtml}
              </div>
            </div>
            <textarea
              class="dialogue-content-input"
              data-idx="${idx}"
              rows="2"
              placeholder="대화 내용을 입력하세요 (Enter로 줄바꿈)"
            >${escapeHtml(item.content || '')}</textarea>
            <div class="dialogue-row-actions">
              <button type="button" class="btn-icon dialogue-action-btn" data-action="up" data-idx="${idx}" title="위로 이동">▲</button>
              <button type="button" class="btn-icon dialogue-action-btn" data-action="down" data-idx="${idx}" title="아래로 이동">▼</button>
              <button type="button" class="btn-icon delete dialogue-action-btn" data-action="delete" data-idx="${idx}" title="삭제">✕</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function syncInputsFromState() {
    el.docType.value = state.docType || 'custom';
    el.schoolYear.value = state.schoolYear || '';
    el.semester.value = state.semester || '1';
    if (el.meetingRound) el.meetingRound.value = state.meetingRound || '1';
    renderApprovalRolesEditor();

    el.meetingDate.value = state.meetingDate || '';
    el.location.value = state.location || '';
    el.attendees.value = state.attendees || '';
    if (el.electiveAgendaTopic) el.electiveAgendaTopic.value = state.electiveAgendaTopic || '';
    applyDocFont(state.docFont || 'pretendard');

    updateElectiveModeUI();
    renderAgendaEditor();
    renderCommitteeDialogueEditor();
    renderElectiveEditor();
    renderDateRecordSelector();
  }

  function renderAgendaEditor() {
    el.agendaList.innerHTML = '';
    state.agendas.forEach((item, index) => {
      const card = document.createElement('div');
      card.className = 'agenda-item';
      card.innerHTML = `
        <div class="agenda-item-header">
          <span class="agenda-item-num">안건 ${index + 1}</span>
          <div class="agenda-item-actions">
            <button type="button" class="btn-icon" data-action="up" data-idx="${index}" title="위로 이동">▲</button>
            <button type="button" class="btn-icon" data-action="down" data-idx="${index}" title="아래로 이동">▼</button>
            <button type="button" class="btn-icon delete" data-action="delete" data-idx="${index}" title="삭제">✕</button>
          </div>
        </div>
        <div class="agenda-fields">
          <input
            type="text"
            class="agenda-topic"
            data-idx="${index}"
            placeholder="안건 제목 (위 개요 표의 '안건'에도 자동 표시됩니다)"
            value="${escapeHtml(item.topic)}"
          />
          <textarea
            class="agenda-content"
            data-idx="${index}"
            rows="3"
            placeholder="주요 협의 내용을 입력하세요"
          >${escapeHtml(item.content)}</textarea>
          <input
            type="text"
            class="agenda-decision"
            data-idx="${index}"
            placeholder="결정 사항 / 비고 (선택)"
            value="${escapeHtml(item.decision)}"
          />
        </div>
      `;
      el.agendaList.appendChild(card);
    });
  }

  function isApplicantCountModified(row) {
    if (!row || row.originalApplicantCount === undefined) return false;
    return String(row.applicantCount ?? '').trim() !== String(row.originalApplicantCount ?? '').trim();
  }

  function isOpenStatusModified(row) {
    if (!row || row.originalOpenStatus === undefined) return false;
    return String(row.openStatus ?? '').trim() !== String(row.originalOpenStatus ?? '').trim();
  }

  function isDecisionChangedSubject(row) {
    const status = String(row?.openStatus || '').trim();
    const decision = String(row?.finalDecision || '').trim();
    if ((status.includes('협의') || status.includes('개설')) && decision === '폐강') {
      return true;
    }
    if (status.includes('폐강') && decision === '개설') {
      return true;
    }
    return false;
  }

  function getPreviewElectiveRows() {
    return getFilteredElectiveRows().filter((r) => {
      const raw = String(r?.applicantCount ?? '').trim();
      if (raw) {
        const m = raw.match(/\d+/);
        if (m && parseInt(m[0], 10) === 0) return false;
      }
      return r.finalDecision === '개설' || r.finalDecision === '폐강';
    });
  }

  function getAutoFillConfig() {
    const cfg = state.autoFillConfig || {};
    const threshold = parseInt(cfg.minCountThreshold, 10);
    return {
      applyMode: 'consult_only',
      minCountThreshold: !isNaN(threshold) && threshold >= 0 ? threshold : DEFAULT_AUTOFILL_CONFIG.minCountThreshold,
      consultOpenText: cfg.consultOpenText ?? DEFAULT_AUTOFILL_CONFIG.consultOpenText,
      closeToOpenText: cfg.closeToOpenText ?? DEFAULT_AUTOFILL_CONFIG.closeToOpenText,
      closeText: cfg.closeText ?? DEFAULT_AUTOFILL_CONFIG.closeText,
    };
  }

  function getAutoFillHintText(cfg) {
    return cfg.applyMode === 'all_by_count'
      ? `전체 과목 대상 (${cfg.minCountThreshold}명 이하 폐강 · 초과 개설)`
      : `개설 상태가 '협의'인 과목만 자동 입력`;
  }

  function getUniqueOpenStatusOptions() {
    const seen = new Set();
    state.electiveRows.forEach((r) => {
      const s = String(r.openStatus || '').trim();
      if (s) seen.add(s);
    });
    return Array.from(seen);
  }

  function renderElectiveEditor() {
    if (state.electiveFileName && state.electiveRows.length > 0) {
      el.electiveFileStatus.textContent = `${state.electiveFileName} (총 ${state.electiveRows.length}개 과목)`;
    } else {
      el.electiveFileStatus.textContent = '업로드된 파일이 없습니다. (클릭 또는 파일 드래그)';
    }

    const groups = getUniqueSubjectGroups();
    if (groups.length === 0) {
      el.subjectGroupFilterBox.classList.add('hidden');
      el.subjectGroupCheckboxes.innerHTML = '';
      el.electiveRowsEditor.innerHTML = '';
      return;
    }

    el.subjectGroupFilterBox.classList.remove('hidden');

    // 개설 상태 클릭형 필터 알약 버튼 생성
    const filters = state.electiveFilters || { grade: '', semester: '', openStatus: '' };
    const selectedSet = new Set(state.selectedSubjectGroups);
    const groupScopedRows = state.electiveRows.filter((r) => selectedSet.has((r.subjectGroup || '').trim()));
    const statusOrder = ['협의', '폐강 예정', '개설 예정', '개설 확정', '폐강 확정'];
    const statusCounts = new Map();
    groupScopedRows.forEach((r) => {
      const st = String(r.openStatus || '').trim();
      if (st) statusCounts.set(st, (statusCounts.get(st) || 0) + 1);
    });
    const uniqueStatuses = Array.from(statusCounts.keys()).sort((a, b) => {
      const ia = statusOrder.findIndex((k) => a.includes(k));
      const ib = statusOrder.findIndex((k) => b.includes(k));
      const ra = ia === -1 ? 99 : ia;
      const rb = ib === -1 ? 99 : ib;
      return ra !== rb ? ra - rb : a.localeCompare(b, 'ko');
    });
    const getStatusBtnCls = (s) => {
      if (s.includes('협의')) return 'status-consult';
      if (s.includes('폐강') && s.includes('예정')) return 'status-close-planned';
      if (s.includes('폐강')) return 'status-close';
      if (s.includes('개설') && s.includes('예정')) return 'status-open-planned';
      if (s.includes('개설')) return 'status-open';
      return '';
    };
    if (el.electiveStatusFilterPills) {
      el.electiveStatusFilterPills.innerHTML = [
        `<button type="button" class="status-filter-btn status-all ${!filters.openStatus ? 'active' : ''}" data-status-val="">전체 (${groupScopedRows.length})</button>`,
        ...uniqueStatuses.map((st) => {
          const active = filters.openStatus === st;
          const cls = getStatusBtnCls(st);
          return `<button type="button" class="status-filter-btn ${cls} ${active ? 'active' : ''}" data-status-val="${escapeHtml(st)}">${escapeHtml(st)} (${statusCounts.get(st)})</button>`;
        }),
      ].join('');
    }
    el.subjectGroupCheckboxes.innerHTML = groups
      .map((g) => {
        const checked = selectedSet.has(g);
        const count = state.electiveRows.filter((r) => (r.subjectGroup || '').trim() === g).length;
        return `
          <label class="subject-chip ${checked ? 'checked' : ''}">
            <input type="checkbox" class="subject-group-checkbox" value="${escapeHtml(g)}" ${checked ? 'checked' : ''} />
            <span>${escapeHtml(g)} (${count})</span>
          </label>
        `;
      })
      .join('');

    const filtered = getFilteredElectiveRows();
    if (state.selectedSubjectGroups.length === 0) {
      el.electiveRowsEditor.innerHTML =
        '<p class="help-text">위 <strong>교과군 선택</strong>에서 작성할 교과군을 체크해 주세요.</p>';
      return;
    }
    if (filtered.length === 0) {
      el.electiveRowsEditor.innerHTML =
        '<p class="help-text">선택한 조건(학년~개설 상태)에 해당하는 과목이 없습니다.</p>';
      return;
    }

    const isZeroApplicantRow = (row) => {
      const raw = String(row?.applicantCount ?? '').trim();
      if (!raw) return false;
      const m = raw.match(/\d+/);
      return m ? parseInt(m[0], 10) === 0 : false;
    };

    const nonZeroRows = filtered.filter((r) => !isZeroApplicantRow(r));
    const zeroRows = filtered.filter((r) => isZeroApplicantRow(r));
    const grouped = groupElectiveRowsByGradeSemester(nonZeroRows);
    const cfg = getAutoFillConfig();
    const settingsPanelHtml = autoFillSettingsOpen
      ? `
        <div class="autofill-settings-panel" id="autoFillSettingsPanel">
          <div class="autofill-settings-head">
            <strong>⚙️ 자동 채우기 설정</strong>
            <div class="autofill-settings-head-btns">
              <button type="button" id="btnResetAutoFillConfig" class="btn-link">기본값 복원</button>
              <span>·</span>
              <button type="button" id="btnCloseAutoFillSettings" class="btn-link">닫기</button>
            </div>
          </div>
          <div class="autofill-settings-grid">
            <div class="autofill-setting-item">
              <label for="cfgApplyMode">적용 대상</label>
              <select id="cfgApplyMode" class="autofill-config-input" data-config-key="applyMode">
                <option value="consult_only" selected>개설 상태 '협의' 과목만</option>
              </select>
            </div>
            <div class="autofill-setting-item">
              <label for="cfgMinCountThreshold">폐강 기준 인원 (명 이하)</label>
              <input type="number" id="cfgMinCountThreshold" class="autofill-config-input" data-config-key="minCountThreshold" min="0" value="${cfg.minCountThreshold}" />
            </div>
            <div class="autofill-setting-item autofill-setting-full">
              <label for="cfgConsultOpenText">개설 문구 ('협의' / 기준 인원 초과)</label>
              <input type="text" id="cfgConsultOpenText" class="autofill-config-input" data-config-key="consultOpenText" value="${escapeHtml(cfg.consultOpenText)}" />
            </div>
            <div class="autofill-setting-item autofill-setting-full">
              <label for="cfgCloseToOpenText">'폐강 예정' → '개설' 선택 시 문구</label>
              <input type="text" id="cfgCloseToOpenText" class="autofill-config-input" data-config-key="closeToOpenText" value="${escapeHtml(cfg.closeToOpenText)}" />
            </div>
            <div class="autofill-setting-item autofill-setting-full">
              <label class="checkbox-inline" for="cfgMergeSameOpinion">
                <input type="checkbox" id="cfgMergeSameOpinion" ${state.mergeSameOpinion ? 'checked' : ''} />
                <span>🔗 동일 내용 병합 (연속된 동일 협의 내용 셀 병합)</span>
              </label>
            </div>
          </div>
        </div>
      `
      : '';
    const autofillBarHtml = `
      <div class="elective-autofill-bar">
        <span class="autofill-hint" id="autoFillHintText">${escapeHtml(getAutoFillHintText(cfg))}</span>
        <div class="autofill-actions">
          <button type="button" id="btnAutoFillOpinion" class="btn btn-sm btn-outline">
            ✨ 협의 내용 자동 채우기
          </button>
          <button type="button" id="btnAutoFillSettings" class="btn-icon-gear ${autoFillSettingsOpen ? 'active' : ''}" title="자동 채우기 설정" aria-label="자동 채우기 설정">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
          </button>
        </div>
      </div>
      ${settingsPanelHtml}
    `;
    const openStatusOptions = getUniqueOpenStatusOptions();
    const renderRowHtml = (row, idx, showTermPrefix = false) => {
      const statusClass = row.openStatus.includes('협의')
        ? 'status-consult'
        : (row.openStatus.includes('폐강') && row.openStatus.includes('예정'))
          ? 'status-close-planned'
          : row.openStatus.includes('폐강')
            ? 'status-close'
            : (row.openStatus.includes('개설') && row.openStatus.includes('예정'))
              ? 'status-open-planned'
              : row.openStatus.includes('개설')
                ? 'status-open'
                : '';
      const rowStatusVal = String(row.openStatus || '').trim();
      const rowStatusOpts =
        rowStatusVal && !openStatusOptions.includes(rowStatusVal)
          ? [rowStatusVal, ...openStatusOptions]
          : openStatusOptions.length > 0
            ? openStatusOptions
            : ['개설 예정', '폐강 예정', '협의'];
      const statusOptionsHtml = rowStatusOpts
        .map(
          (opt) =>
            `<option value="${escapeHtml(opt)}" ${opt === rowStatusVal ? 'selected' : ''}>${escapeHtml(opt)}</option>`
        )
        .join('');
      const decisionVal =
        row.finalDecision === '개설' || row.finalDecision === '폐강' ? row.finalDecision : '';
      const termBadge = showTermPrefix
        ? `<span style="font-size:10.5px; color:#64748b; font-weight:600; margin-right:4px;">[${escapeHtml(`${row.grade || ''} ${row.semester || ''}`.trim())}]</span>`
        : '';
      const decisionClass =
        decisionVal === '개설' ? 'decision-open' : decisionVal === '폐강' ? 'decision-close' : '';
      const isConsultStatus = String(row.openStatus || '').trim().includes('협의');
      const isUnselected = decisionVal === '';
      const opinionPlaceholder = isConsultStatus
        ? '개설 또는 폐강을 선택 후 협의 내용을 입력해 주세요.'
        : isUnselected
          ? "'없음(미작성)'인 경우, 다음과 같이 협의된 것으로 처리합니다.\n(개설 예정 과목: 개설  /  폐강 예정 과목: 폐강)"
          : '협의 내용 입력 (Enter로 줄바꿈)';
      const emptyOptionHtml = isConsultStatus
        ? (decisionVal === '' ? '<option value="" disabled selected>선택 필수</option>' : '')
        : `<option value="" ${decisionVal === '' ? 'selected' : ''}>없음(미작성)</option>`;
      return `
        <tr data-row-id="${escapeHtml(row.id)}">
          <td>${idx + 1}</td>
          <td class="col-left">
            ${termBadge}<strong>${escapeHtml(row.subjectName || '-')}</strong>
          </td>
          <td>
            ${
              isAdminMode
                ? `<input
                    type="text"
                    inputmode="numeric"
                    class="elective-count-input${isApplicantCountModified(row) ? ' is-modified' : ''}"
                    data-row-id="${escapeHtml(row.id)}"
                    value="${escapeHtml(row.applicantCount ?? '')}"
                    aria-label="${escapeHtml(row.subjectName || '과목')} 인원"
                  />`
                : `<span class="${isApplicantCountModified(row) ? 'count-underlined-editor' : ''}">${escapeHtml(row.applicantCount || '-')}</span>`
            }
          </td>
          <td>
            ${
              isAdminMode
                ? `<select
                    class="elective-status-select ${statusClass}${isOpenStatusModified(row) ? ' is-modified' : ''}"
                    data-row-id="${escapeHtml(row.id)}"
                    aria-label="${escapeHtml(row.subjectName || '과목')} 개설 상태"
                  >
                    ${statusOptionsHtml}
                  </select>`
                : `<span class="meta-pill ${statusClass}${isOpenStatusModified(row) ? ' is-modified' : ''}">${escapeHtml(row.openStatus || '-')}</span>`
            }
          </td>
          <td>
            <select class="elective-decision-select ${decisionClass}" data-row-id="${escapeHtml(row.id)}" aria-label="협의 의견 선택">
              ${emptyOptionHtml}
              <option value="개설" ${decisionVal === '개설' ? 'selected' : ''}>개설</option>
              <option value="폐강" ${decisionVal === '폐강' ? 'selected' : ''}>폐강</option>
            </select>
          </td>
          <td>
            <textarea
              class="elective-opinion-input ${isUnselected ? 'is-unselected' : ''}"
              data-row-id="${escapeHtml(row.id)}"
              rows="2"
              placeholder="${escapeHtml(opinionPlaceholder)}"
            >${escapeHtml(row.opinion)}</textarea>
          </td>
        </tr>
      `;
    };

    const zeroSectionHtml = zeroRows.length > 0
      ? `
        <div class="editor-term-group" style="border-color: #fdba74; background: #fffaf5;">
          <div class="editor-term-title" style="background: #ffedd5; color: #9a3412;">
            <span>🚫 폐강 예정 과목 (0명) <span style="font-size:11px; font-weight:500;">(인쇄 미리보기 제외)</span></span>
            <span class="editor-term-count">${zeroRows.length}개 과목</span>
          </div>
          <div class="editor-table-scroll">
            <table class="editor-elective-table">
              <thead>
                <tr>
                  <th>연번</th>
                  <th>과목</th>
                  <th>인원</th>
                  <th>개설 상태</th>
                  <th>협의 의견</th>
                  <th>협의 내용</th>
                </tr>
              </thead>
              <tbody>
                ${zeroRows.map((row, idx) => renderRowHtml(row, idx, true)).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `
      : '';

    el.electiveRowsEditor.innerHTML =
      autofillBarHtml +
      grouped
        .map((termGroup) => {
        const rowsHtml = termGroup.rows
          .map((row, idx) => renderRowHtml(row, idx, false))
          .join('');

        return `
          <div class="editor-term-group">
            <div class="editor-term-title">
              <span>📌 ${escapeHtml(termGroup.label)}</span>
              <span class="editor-term-count">${termGroup.rows.length}개 과목</span>
            </div>
            <div class="editor-table-scroll">
              <table class="editor-elective-table">
                <thead>
                  <tr>
                    <th>연번</th>
                    <th>과목</th>
                    <th>인원</th>
                    <th>개설 상태</th>
                    <th>협의 의견</th>
                    <th>협의 내용</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtml}
                </tbody>
              </table>
            </div>
          </div>
        `;
      })
      .join('') +
      zeroSectionHtml;

    el.electiveRowsEditor.querySelectorAll('.elective-opinion-input').forEach(autoResizeTextarea);
  }

  function autoResizeTextarea(textarea) {
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.max(38, textarea.scrollHeight)}px`;
  }

  function renderPreview() {
    const attendeeList = parseAttendees(state.attendees);
    el.attendeeCountBadge.textContent = `총 ${attendeeList.length}명`;

    const renderTitleHtml = (text) =>
      text
        .split('\n')
        .map((line) => {
          const m = line.match(/^(.*?)(\([^)]+\))(\s*)$/);
          if (m) {
            return `${escapeHtml(m[1])}<span class="doc-title-subject">${escapeHtml(m[2])}</span>${escapeHtml(m[3])}`;
          }
          return escapeHtml(line);
        })
        .join('\n');

    const rawTitle = state.docTitle.trim() || '교과 협의록';
    el.pvDocTitle.innerHTML = renderTitleHtml(rawTitle);

    // 결재란 렌더링
    const activeRoles = state.approvalRoles.map((r) => r.trim()).filter(Boolean);
    if (activeRoles.length > 0) {
      el.pvApprovalTable.style.display = 'table';
      const headerCells = activeRoles
        .map((role) => `<th class="role-cell">${escapeHtml(role)}</th>`)
        .join('');
      const signCells = activeRoles.map(() => `<td class="sign-cell"></td>`).join('');
      el.pvApprovalTable.innerHTML = `
        <tbody>
          <tr>
            <th rowspan="2" class="approval-label-col">결<br/>재</th>
            ${headerCells}
          </tr>
          <tr>
            ${signCells}
          </tr>
        </tbody>
      `;
    } else {
      el.pvApprovalTable.style.display = 'none';
      el.pvApprovalTable.innerHTML = '';
    }

    // 제목 2번째 줄이 길어져 3행 이상으로 줄바꿈되는 경우, 괄호 안 과목 부분 전체를 3번째 줄로 내림
    const titleLines = rawTitle.split('\n');
    if (titleLines.length === 2) {
      const lineHeightPx = parseFloat(window.getComputedStyle(el.pvDocTitle).lineHeight);
      if (lineHeightPx > 0 && el.pvDocTitle.offsetHeight > lineHeightPx * 2.5) {
        const match = titleLines[1].match(/^(.+?)\s*(\([^)]+\))$/);
        if (match) {
          el.pvDocTitle.innerHTML = renderTitleHtml(`${titleLines[0]}\n${match[1]}\n${match[2]}`);
        }
      }
    }

    // 협의 개요 표
    el.pvDate.textContent = formatKoreanDate(state.meetingDate, true);
    el.pvLocation.textContent = state.location.trim() || '-';
    if (isCommitteeDocType() && attendeeList.length > 0) {
      el.pvAttendees.innerHTML = `<div class="pv-sign-list">${attendeeList
        .map(
          (name) =>
            `<span class="pv-sign-slot">${escapeHtml(name)}<span class="pv-sign-space" aria-hidden="true"></span></span>`
        )
        .join('')}</div>`;
    } else {
      el.pvAttendees.textContent = attendeeList.length > 0 ? attendeeList.join(', ') : '-';
    }
    el.pvAgendaSummary.textContent = getAgendaSummaryText();

    // 3번 표 렌더링 (일반 vs 선택과목)
    if (isElectiveMode()) {
      const filtered = getPreviewElectiveRows();
      const buildElectiveTableShell = (tbodyHtml) => `
        <table class="doc-table elective-table">
          <thead>
            <tr>
              <th>연번</th>
              <th>과목</th>
              <th>인원</th>
              <th>개설 상태</th>
              <th>협의 의견</th>
              <th class="col-opinion">협의 내용</th>
            </tr>
          </thead>
          <tbody>
            ${tbodyHtml}
          </tbody>
        </table>
      `;

      el.pvElectiveTablesWrap.style.removeProperty('--subject-col-width');

      if (filtered.length === 0) {
        el.pvElectiveTablesWrap.innerHTML = buildElectiveTableShell(`
          <tr>
            <td colspan="6" style="text-align:center; color:#64748b; padding: 18px;">
              엑셀 파일을 업로드하고 작성할 교과군을 선택해 주세요.
            </td>
          </tr>
        `);
      } else {
        const isZeroApplicantRow = (row) => {
      const raw = String(row?.applicantCount ?? '').trim();
      if (!raw) return false;
      const m = raw.match(/\d+/);
      return m ? parseInt(m[0], 10) === 0 : false;
    };

    const nonZeroRows = filtered.filter((r) => !isZeroApplicantRow(r));
    const zeroRows = filtered.filter((r) => isZeroApplicantRow(r));
    const grouped = groupElectiveRowsByGradeSemester(nonZeroRows);
        el.pvElectiveTablesWrap.innerHTML = grouped
          .map((termGroup) => {
            const rowsHtml = termGroup.rows
              .map((row, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td class="col-subject-name${isDecisionChangedSubject(row) ? ' subject-underlined' : ''}">${escapeHtml(row.subjectName || '-')}</td>
                    <td class="${isApplicantCountModified(row) ? 'count-underlined' : ''}">${escapeHtml(row.applicantCount || '-')}</td>
                    <td>${escapeHtml(row.openStatus || '-')}</td>
                    <td>${escapeHtml(row.finalDecision || '')}</td>
                    <td class="col-opinion">${escapeHtml(row.opinion || '-')}</td>
                  </tr>
                `)
              .join('');

            return `
              <div class="pv-term-block">
                <div class="doc-subtable-title">[${escapeHtml(termGroup.label)}]</div>
                ${buildElectiveTableShell(rowsHtml)}
              </div>
            `;
          })
          .join('');

        const subjectCells = el.pvElectiveTablesWrap.querySelectorAll(
          '.elective-table th:nth-child(2), .elective-table td.col-subject-name'
        );
        let maxSubjectWidth = 0;
        subjectCells.forEach((cell) => {
          if (cell.offsetWidth > maxSubjectWidth) {
            maxSubjectWidth = cell.offsetWidth;
          }
        });
        if (maxSubjectWidth > 0) {
          el.pvElectiveTablesWrap.style.setProperty('--subject-col-width', `${maxSubjectWidth}px`);
        }
      }
    } else if (isCommitteeDocType()) {
      const dialogues = Array.isArray(state.committeeDialogues) ? state.committeeDialogues : [];
      if (dialogues.length === 0) {
        el.pvCommitteeDialogueBox.innerHTML =
          '<p style="margin:0; color:#64748b; text-align:center;">등록된 회의 내용이 없습니다.</p>';
      } else {
        el.pvCommitteeDialogueBox.innerHTML = dialogues
          .map(
            (item) => `
          <div class="pv-dialogue-row">
            <span class="pv-dialogue-speaker">${escapeHtml(item.speaker || '발언자')}</span>
            <span class="pv-dialogue-sep">:</span>
            <span class="pv-dialogue-text">${escapeHtml(item.content || '-')}</span>
          </div>
        `
          )
          .join('');
      }
    } else {
      if (state.agendas.length === 0) {
        el.pvAgendaBody.innerHTML = `
          <tr>
            <td colspan="4" style="text-align:center; color:#64748b; padding: 18px;">
              등록된 협의 안건이 없습니다.
            </td>
          </tr>
        `;
      } else {
        el.pvAgendaBody.innerHTML = state.agendas
          .map(
            (item, idx) => `
            <tr>
              <td class="col-num">${idx + 1}</td>
              <td class="col-topic">${escapeHtml(item.topic || '-')}</td>
              <td class="col-content">${escapeHtml(item.content || '-')}</td>
              <td class="col-decision">${escapeHtml(item.decision || '-')}</td>
            </tr>
          `
          )
          .join('');
      }
    }

    renderPaginatedPreview();
  }

  function renderPaginatedPreview() {
    const container = el.pvPaginatedContainer;
    if (!container || !el.a4Document) return;

    const pxPerMm = el.a4Document.offsetWidth / 210;
    if (!pxPerMm || isNaN(pxPerMm)) return;

    // A4 세로 297mm - 상단(20mm) - 하단(12mm) = 265mm
    const maxContentHeight = 265 * pxPerMm;
    const pages = [];

    const createSheet = () => {
      const sheet = document.createElement('article');
      sheet.className = 'a4-page a4-preview-sheet';
      return sheet;
    };

    const subjectColWidth = el.pvElectiveTablesWrap.style.getPropertyValue('--subject-col-width');
    if (subjectColWidth) {
      container.style.setProperty('--subject-col-width', subjectColWidth);
    } else {
      container.style.removeProperty('--subject-col-width');
    }

    let currentSheet = createSheet();
    let usedHeight = 0;

    const headerRow = el.a4Document.querySelector('.doc-header-row');
    const infoTable = el.a4Document.querySelector('.info-table');
    const sectionTitle = el.pvAgendaSectionTitle;

    [headerRow, infoTable, sectionTitle].forEach((node) => {
      if (!node) return;
      const cs = window.getComputedStyle(node);
      const mt = parseFloat(cs.marginTop) || 0;
      const mb = parseFloat(cs.marginBottom) || 0;
      usedHeight += node.offsetHeight + mt + mb;
      currentSheet.appendChild(node.cloneNode(true));
    });

    const startNewSheet = () => {
      pages.push(currentSheet);
      currentSheet = createSheet();
      usedHeight = 0;
    };

    if (isElectiveMode()) {
      const wrap = document.createElement('div');
      wrap.className = 'pv-elective-tables-wrap';
      currentSheet.appendChild(wrap);
      let currentWrap = wrap;

      const blocks = Array.from(el.pvElectiveTablesWrap.querySelectorAll('.pv-term-block'));
      const fallbackTable = blocks.length === 0 ? el.pvElectiveTablesWrap.querySelector('table') : null;

      if (fallbackTable) {
        currentWrap.appendChild(fallbackTable.cloneNode(true));
      } else {
        blocks.forEach((block, bIdx) => {
          const titleEl = block.querySelector('.doc-subtable-title');
          const tableEl = block.querySelector('table');
          if (!tableEl) return;

          const titleH = titleEl ? titleEl.offsetHeight + 6 : 0;
          const theadEl = tableEl.tHead;
          const theadH = theadEl ? theadEl.offsetHeight : 0;
          const rows = tableEl.tBodies[0] ? Array.from(tableEl.tBodies[0].rows) : [];
          const firstRowH = rows[0] ? rows[0].offsetHeight : 0;
          const blockGap = bIdx > 0 ? 10 : 0;

          if (
            usedHeight + blockGap + titleH + theadH + firstRowH > maxContentHeight &&
            usedHeight > 0
          ) {
            startNewSheet();
            currentWrap = document.createElement('div');
            currentWrap.className = 'pv-elective-tables-wrap';
            currentSheet.appendChild(currentWrap);
          } else {
            usedHeight += blockGap;
          }

          let termBlock = document.createElement('div');
          termBlock.className = 'pv-term-block';
          if (titleEl) {
            termBlock.appendChild(titleEl.cloneNode(true));
            usedHeight += titleH;
          }

          const buildContTable = () => {
            const tbl = document.createElement('table');
            tbl.className = tableEl.className;
            if (theadEl) tbl.appendChild(theadEl.cloneNode(true));
            const tb = document.createElement('tbody');
            tbl.appendChild(tb);
            return { tbl, tb };
          };

          let { tbl, tb } = buildContTable();
          usedHeight += theadH;
          termBlock.appendChild(tbl);
          currentWrap.appendChild(termBlock);

          rows.forEach((row) => {
            const rH = row.offsetHeight;
            if (usedHeight + rH > maxContentHeight && tb.rows.length > 0) {
              startNewSheet();
              currentWrap = document.createElement('div');
              currentWrap.className = 'pv-elective-tables-wrap';
              currentSheet.appendChild(currentWrap);

              termBlock = document.createElement('div');
              termBlock.className = 'pv-term-block';
              ({ tbl, tb } = buildContTable());
              usedHeight += theadH;
              termBlock.appendChild(tbl);
              currentWrap.appendChild(termBlock);
            }
            tb.appendChild(row.cloneNode(true));
            usedHeight += rH;
          });
        });
      }
    } else if (isCommitteeDocType()) {
      const box = el.pvCommitteeDialogueBox;
      if (box) {
        let curBox = document.createElement('div');
        curBox.className = 'pv-dialogue-box';
        currentSheet.appendChild(curBox);
        usedHeight += 24;

        Array.from(box.children).forEach((child) => {
          const cH = child.offsetHeight + 9;
          if (usedHeight + cH > maxContentHeight && curBox.children.length > 0) {
            startNewSheet();
            curBox = document.createElement('div');
            curBox.className = 'pv-dialogue-box';
            currentSheet.appendChild(curBox);
            usedHeight += 24;
          }
          curBox.appendChild(child.cloneNode(true));
          usedHeight += cH;
        });
      }
    } else {
      const tableEl = el.pvStandardAgendaTable;
      if (tableEl && !tableEl.classList.contains('hidden')) {
        const colgroupEl = tableEl.querySelector('colgroup');
        const theadEl = tableEl.tHead;
        const theadH = theadEl ? theadEl.offsetHeight : 0;
        const rows = tableEl.tBodies[0] ? Array.from(tableEl.tBodies[0].rows) : [];

        const buildAgendaContTable = () => {
          const tbl = document.createElement('table');
          tbl.className = tableEl.className;
          if (colgroupEl) tbl.appendChild(colgroupEl.cloneNode(true));
          if (theadEl) tbl.appendChild(theadEl.cloneNode(true));
          const tb = document.createElement('tbody');
          tbl.appendChild(tb);
          return { tbl, tb };
        };

        let { tbl, tb } = buildAgendaContTable();
        usedHeight += theadH;
        currentSheet.appendChild(tbl);

        rows.forEach((row) => {
          const rH = row.offsetHeight;
          if (usedHeight + rH > maxContentHeight && tb.rows.length > 0) {
            startNewSheet();
            ({ tbl, tb } = buildAgendaContTable());
            usedHeight += theadH;
            currentSheet.appendChild(tbl);
          }
          tb.appendChild(row.cloneNode(true));
          usedHeight += rH;
        });
      }
    }

    pages.push(currentSheet);

    container.innerHTML = '';
    pages.forEach((sheet, idx) => {
      if (state.mergeSameOpinion) {
        sheet.querySelectorAll('.elective-table tbody').forEach(applyOpinionRowspan);
      }
      const wrapper = document.createElement('div');
      wrapper.className = 'a4-page-block';
      const label = document.createElement('div');
      label.className = 'a4-page-label no-print';
      label.textContent = `${idx + 1} / ${pages.length} 페이지`;
      wrapper.appendChild(label);
      wrapper.appendChild(sheet);
      container.appendChild(wrapper);
    });

    if (state.mergeSameOpinion && isElectiveMode()) {
      el.pvElectiveTablesWrap.querySelectorAll('.elective-table tbody').forEach(applyOpinionRowspan);
    }
  }

  function applyOpinionRowspan(tbody) {
    if (!tbody) return;
    const rows = Array.from(tbody.rows);
    let i = 0;
    while (i < rows.length) {
      const cell = rows[i].querySelector('.col-opinion');
      if (!cell) {
        i++;
        continue;
      }
      const text = cell.textContent.trim();
      if (!text || text === '-') {
        i++;
        continue;
      }
      let span = 1;
      while (i + span < rows.length) {
        const nextCell = rows[i + span].querySelector('.col-opinion');
        if (!nextCell || nextCell.textContent.trim() !== text) break;
        span++;
      }
      if (span > 1) {
        cell.rowSpan = span;
        for (let k = 1; k < span; k++) {
          const removeCell = rows[i + k].querySelector('.col-opinion');
          if (removeCell) removeCell.remove();
        }
      }
      i += span;
    }
  }

  function autoFillElectiveOpinions() {
    const filtered = getFilteredElectiveRows();
    if (filtered.length === 0) return;

    const cfg = getAutoFillConfig();
    let updatedCount = 0;

    filtered.forEach((row) => {
      const status = String(row.openStatus || '').trim();
      if (cfg.applyMode === 'consult_only') {
        const hasOpinion = Boolean(String(row.opinion || '').trim());
        if (status.includes('협의') && !hasOpinion) {
          if (!row.finalDecision) {
            row.finalDecision = '개설';
          }
          row.opinion = cfg.consultOpenText;
          updatedCount++;
        }
      } else {
        const count = parseInt(String(row.applicantCount || '').replace(/[^0-9]/g, ''), 10);
        if (row.finalDecision === '개설') {
          row.opinion = status.includes('폐강') ? cfg.closeToOpenText : cfg.consultOpenText;
          updatedCount++;
        } else if (row.finalDecision === '폐강') {
          row.opinion = cfg.closeText;
          updatedCount++;
        } else if (!isNaN(count)) {
          if (count <= cfg.minCountThreshold) {
            row.finalDecision = '폐강';
            row.opinion = cfg.closeText;
          } else {
            row.finalDecision = '개설';
            row.opinion = cfg.consultOpenText;
          }
          updatedCount++;
        }
      }
    });

    if (updatedCount === 0) {
      showToast(
        cfg.applyMode === 'consult_only'
          ? '자동 채우기할 빈 "협의" 상태 과목이 없습니다.'
          : '자동 채우기할 대상 과목이 없습니다.'
      );
      return;
    }

    saveState();
    renderElectiveEditor();
    renderPreview();
    showToast(`${updatedCount}개 과목의 협의 내용을 자동 채우기 했습니다.`);
  }

  function applyDocFont(fontKey) {
    const key = DOC_FONT_MAP[fontKey] ? fontKey : 'pretendard';
    document.documentElement.style.setProperty('--doc-font-family', DOC_FONT_MAP[key]);
    if (el.docFontSelect) {
      el.docFontSelect.value = key;
    }
  }

  function applyZoom(zoom) {
    currentZoom = zoom;
    el.a4SheetWrapper.style.transform = `scale(${zoom})`;
    el.zoomButtons.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.zoom) === zoom);
    });
  }

  function refreshAutoTitle() {
    if (state.docType !== 'custom') {
      state.docTitle = buildDocTitle(state);
    }
  }

  function syncSubjectNameFromSelectedGroups() {
    const groups = state.selectedSubjectGroups || [];
    if (groups.length === 1) {
      state.subjectName = groups[0];
    } else if (groups.length > 1) {
      state.subjectName = groups.join(',');
    } else {
      state.subjectName = '';
    }
    refreshAutoTitle();
  }

  // ===== 업로드 엑셀 파싱 =====
  function normalizeHeader(cell) {
    return String(cell ?? '').replace(/\s+/g, '').trim();
  }

  function isTruthyMark(val) {
    const s = String(val ?? '').trim().toUpperCase();
    return ['O', 'Y', 'YES', 'TRUE', '1', 'V', '✓', '✔', '○', '◎', '●', '☑', '확정', '예', '개설', '폐강'].includes(s);
  }

  async function handleElectiveExcelUpload(file) {
    if (!window.XLSX) {
      showToast('엑셀 파싱 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const workbook = window.XLSX.read(buffer, { type: 'array' });
      const isCsv = file.name.toLowerCase().endsWith('.csv');
      const targetSheetName = isCsv
        ? workbook.SheetNames[0]
        : workbook.SheetNames.find((name) => name.trim() === '전체 통합') ||
          workbook.SheetNames.find((name) => name.replace(/\s+/g, '') === '전체통합');

      if (!targetSheetName) {
        showToast("엑셀 파일에서 '전체 통합' 시트 탭을 찾을 수 없습니다.");
        return;
      }

      const sheet = workbook.Sheets[targetSheetName];
      const rows = window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

      // 헤더 행 찾기 ('교과군'과 '과목명'이 포함된 행)
      let headerIdx = -1;
      for (let i = 0; i < Math.min(rows.length, 20); i++) {
        const normalized = rows[i].map(normalizeHeader);
        if (normalized.includes('교과군') && normalized.includes('과목명')) {
          headerIdx = i;
          break;
        }
      }

      if (headerIdx === -1) {
        showToast("엑셀에서 '교과군'과 '과목명' 열을 찾을 수 없습니다.");
        return;
      }

      const headers = rows[headerIdx].map(normalizeHeader);
      const findCol = (...candidates) =>
        headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

      const colMap = {
        seq: findCol('연번', '순번', '번호'),
        grade: findCol('학년'),
        semester: findCol('학기'),
        subjectGroup: findCol('교과군'),
        subjectName: findCol('과목명'),
        applicantCount: findCol('수강신청인원', '신청인원'),
        openStatus: findCol('개설상태'),
        closeConfirm: findCol('폐강확정'),
        openConfirm: findCol('개설확정'),
        opinion: findCol('업무담당자및교과협의회의견', '업무담당자의견', '교과협의회의견', '의견'),
      };

      const parsedRows = [];
      for (let r = headerIdx + 1; r < rows.length; r++) {
        const row = rows[r];
        const seqVal = colMap.seq >= 0
          ? String(row[colMap.seq] ?? '').trim()
          : String(row[0] ?? '').trim();
        if (seqVal.includes('합계') || seqVal === '총계') continue;
        const subjGroup = colMap.subjectGroup >= 0 ? String(row[colMap.subjectGroup] ?? '').trim() : '';
        const subjName = colMap.subjectName >= 0 ? String(row[colMap.subjectName] ?? '').trim() : '';
        if (!subjGroup && !subjName) continue;

        const opinionText = colMap.opinion >= 0 ? String(row[colMap.opinion] ?? '').trim() : '';
        const startsWithClose = /^[\s\[\(]*폐강/.test(opinionText);
        const startsWithOpen = /^[\s\[\(]*개설/.test(opinionText);

        let finalDecision = '';
        const closeVal = colMap.closeConfirm >= 0 ? row[colMap.closeConfirm] : '';
        const openVal = colMap.openConfirm >= 0 ? row[colMap.openConfirm] : '';
        if (isTruthyMark(closeVal)) finalDecision = '폐강';
        else if (isTruthyMark(openVal)) finalDecision = '개설';
        else if (startsWithClose) finalDecision = '폐강';
        else if (startsWithOpen) finalDecision = '개설';

        const cleanedOpinion = (startsWithClose || startsWithOpen)
          ? opinionText.replace(/^[\s\[\(]*(?:개설|폐강)[\]\)\s.:,-]*/, '').trim()
          : '';

        parsedRows.push({
          id: `row-${r}-${Date.now()}`,
          grade: colMap.grade >= 0 ? String(row[colMap.grade] ?? '').trim() : '',
          semester: colMap.semester >= 0 ? String(row[colMap.semester] ?? '').trim() : '',
          subjectGroup: subjGroup || '기타',
          subjectName: subjName,
          applicantCount:
            colMap.applicantCount >= 0 ? String(row[colMap.applicantCount] ?? '').trim() : '',
          originalApplicantCount:
            colMap.applicantCount >= 0 ? String(row[colMap.applicantCount] ?? '').trim() : '',
          openStatus: colMap.openStatus >= 0 ? String(row[colMap.openStatus] ?? '').trim() : '',
          originalOpenStatus: colMap.openStatus >= 0 ? String(row[colMap.openStatus] ?? '').trim() : '',
          finalDecision,
          staffOpinion: opinionText,
          opinion: cleanedOpinion,
        });
      }

      if (parsedRows.length === 0) {
        showToast('불러올 과목 데이터가 없습니다.');
        return;
      }

      state.electiveFileName = file.name;
      state.electiveRows = parsedRows;
      state.selectedSubjectGroups = [];
      state.electiveFilters = { grade: '', semester: '', openStatus: '' };
      syncSubjectNameFromSelectedGroups();
      state.useElectiveTemplate = true;
      updateElectiveModeUI();
      saveState();
      renderElectiveEditor();
      renderPreview();
      const groupCount = getUniqueSubjectGroups().length;
      showToast(`${parsedRows.length}개 과목, ${groupCount}개 교과군을 추출했습니다. 교과군을 선택해 주세요.`);
    } catch (err) {
      console.error(err);
      showToast('엑셀 파일을 읽는 중 오류가 발생했습니다.');
    }
  }

  // ===== 이벤트 바인딩 =====
  function bindEvents() {
    el.docType.addEventListener('change', (e) => {
      switchDocType(e.target.value);
    });

    el.dateRecordSelect?.addEventListener('change', (e) => {
      switchDateRecord(e.target.value);
    });

    el.inputNewDateRecord?.addEventListener('change', (e) => {
      if (e.target.value) {
        createOrSelectDateRecord(e.target.value);
      }
    });

    el.btnAddNewDateRecord?.addEventListener('click', () => {
      if (typeof el.inputNewDateRecord?.showPicker === 'function') {
        try {
          el.inputNewDateRecord.showPicker();
        } catch {
          el.inputNewDateRecord.focus();
        }
      } else {
        el.inputNewDateRecord?.click();
      }
    });

    el.btnDeleteDateRecord?.addEventListener('click', () => {
      const currentType = state.docType || '선택과목 개설 논의 협의록';
      const bucket = ensureTypeRecords(currentType);
      const keys = Object.keys(bucket.records).sort((a, b) => b.localeCompare(a));
      if (keys.length <= 1) {
        if (!confirm('현재 날짜의 협의록 내용을 초기화할까요?')) return;
        state = buildStateForDocType(currentType, null, loadUserSettings(), bucket.activeDate);
        bucket.records[bucket.activeDate] = state;
        saveState();
        syncInputsFromState();
        updateElectiveModeUI();
        renderAgendaEditor();
        renderCommitteeDialogueEditor();
        renderElectiveEditor();
        renderPreview();
        showToast('현재 날짜 협의록을 초기화했습니다.');
        return;
      }
      if (!confirm(`${bucket.activeDate} 협의록을 삭제할까요?`)) return;
      delete bucket.records[bucket.activeDate];
      const nextDate = Object.keys(bucket.records).sort((a, b) => b.localeCompare(a))[0];
      bucket.activeDate = nextDate;
      state = buildStateForDocType(currentType, bucket.records[nextDate], loadUserSettings(), nextDate);
      saveState();
      syncInputsFromState();
      updateElectiveModeUI();
      renderAgendaEditor();
      renderCommitteeDialogueEditor();
      renderElectiveEditor();
      renderPreview();
      showToast('선택한 날짜의 협의록을 삭제했습니다.');
    });

    el.btnModeStandard.addEventListener('click', () => {
      state.useElectiveTemplate = false;
      if (state.docType === '선택과목 개설 논의 협의록') {
        state.docType = '교과 협의록';
        el.docType.value = state.docType;
        refreshAutoTitle();
      }
      updateElectiveModeUI();
      saveState();
      renderPreview();
    });

    el.btnModeElective.addEventListener('click', () => {
      state.useElectiveTemplate = true;
      updateElectiveModeUI();
      saveState();
      renderElectiveEditor();
      renderPreview();
    });

    ['schoolYear', 'semester', 'meetingRound'].forEach((key) => {
      if (!el[key]) return;
      const eventName = key === 'semester' ? 'change' : 'input';
      el[key].addEventListener(eventName, (e) => {
        state[key] = e.target.value;
        refreshAutoTitle();
        if (key === 'meetingRound' && isCommitteeDocType()) {
          syncAutoOpeningDialogue();
        }
        saveState();
        renderDateRecordSelector();
        renderPreview();
      });
    });

    el.meetingDate.addEventListener('click', () => {
      if (typeof el.meetingDate.showPicker === 'function') {
        try {
          el.meetingDate.showPicker();
        } catch {
          // ignore
        }
      }
    });

    el.calendarButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.dateTarget;
        const targetInput = document.getElementById(targetId);
        if (!targetInput) return;
        targetInput.focus();
        if (typeof targetInput.showPicker === 'function') {
          try {
            targetInput.showPicker();
          } catch {
            // ignore
          }
        }
      });
    });

    const textBindings = [
      ['meetingDate', 'meetingDate'],
      ['location', 'location'],
      ['attendees', 'attendees'],
    ];

    textBindings.forEach(([domKey, stateKey]) => {
      el[domKey].addEventListener('input', (e) => {
        if (stateKey === 'meetingDate') {
          const nextDate = e.target.value;
          const currentType = state.docType || '선택과목 개설 논의 협의록';
          const bucket = ensureTypeRecords(currentType);
          const oldDate = bucket.activeDate;
          state.meetingDate = nextDate;
          if (nextDate && oldDate && nextDate !== oldDate && !bucket.records[nextDate]) {
            delete bucket.records[oldDate];
            bucket.activeDate = nextDate;
          }
          saveState();
          renderDateRecordSelector();
          renderPreview();
          return;
        }
        state[stateKey] = e.target.value;
        saveState();
        renderPreview();
      });
    });

    // 학교교육과정 위원회 회의록 참석자 선택 / 편집 모드
    el.committeeMemberCheckboxes?.addEventListener('change', (e) => {
      if (!e.target.classList.contains('committee-member-checkbox')) return;
      state.selectedCommitteeMembers = Array.from(
        el.committeeMemberCheckboxes.querySelectorAll('.committee-member-checkbox:checked')
      ).map((cb) => cb.value);
      syncCommitteeAttendeesString();
      saveState();
      renderCommitteeAttendees();
      renderCommitteeDialogueEditor();
      renderPreview();
    });

    el.btnToggleAllCommittee?.addEventListener('click', () => {
      const members = getCommitteeMembersList();
      const selected = Array.isArray(state.selectedCommitteeMembers) ? state.selectedCommitteeMembers : [];
      const allSelected = members.length > 0 && selected.length === members.length;
      state.selectedCommitteeMembers = allSelected ? [] : [...members];
      syncCommitteeAttendeesString();
      saveState();
      renderCommitteeAttendees();
      renderCommitteeDialogueEditor();
      renderPreview();
    });

    el.btnEditCommitteeMembers?.addEventListener('click', () => {
      committeeEditMode = !committeeEditMode;
      renderCommitteeAttendees();
    });

    el.btnDoneCommitteeEdit?.addEventListener('click', () => {
      committeeEditMode = false;
      renderCommitteeAttendees();
    });

    el.btnResetCommitteeMembers?.addEventListener('click', () => {
      state.committeeMembers = [...DEFAULT_COMMITTEE_MEMBERS];
      const set = new Set(state.selectedCommitteeMembers || []);
      state.selectedCommitteeMembers = state.committeeMembers.filter((m) => set.has(m));
      syncCommitteeAttendeesString();
      saveUserSettings();
      saveState();
      renderCommitteeAttendees();
      renderCommitteeDialogueEditor();
      renderPreview();
      showToast('위원회 참석자 목록을 기본값으로 복원했습니다.');
    });

    el.btnAddCommitteeMember?.addEventListener('click', () => {
      const val = (el.inputNewCommitteeMember?.value || '').trim();
      if (!val) return;
      const members = getCommitteeMembersList();
      if (members.includes(val)) {
        showToast('이미 목록에 있는 참석자입니다.');
        return;
      }
      members.push(val);
      state.committeeMembers = members;
      if (!Array.isArray(state.selectedCommitteeMembers)) state.selectedCommitteeMembers = [];
      state.selectedCommitteeMembers.push(val);
      el.inputNewCommitteeMember.value = '';
      syncCommitteeAttendeesString();
      saveUserSettings();
      saveState();
      renderCommitteeAttendees();
      renderCommitteeDialogueEditor();
      renderPreview();
    });

    el.inputNewCommitteeMember?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        el.btnAddCommitteeMember?.click();
      }
    });

    el.committeeEditList?.addEventListener('input', (e) => {
      if (!e.target.classList.contains('committee-edit-input')) return;
      const idx = Number(e.target.dataset.idx);
      const members = getCommitteeMembersList();
      const oldName = members[idx];
      const newName = e.target.value.trim();
      if (!newName || oldName === newName) return;
      members[idx] = newName;
      state.committeeMembers = members;
      if (Array.isArray(state.selectedCommitteeMembers)) {
        state.selectedCommitteeMembers = state.selectedCommitteeMembers.map((m) =>
          m === oldName ? newName : m
        );
      }
      syncCommitteeAttendeesString();
      saveUserSettings();
      saveState();
      renderPreview();
    });

    el.committeeEditList?.addEventListener('click', (e) => {
      const delBtn = e.target.closest('.committee-delete-btn');
      if (!delBtn) return;
      const idx = Number(delBtn.dataset.idx);
      const members = getCommitteeMembersList();
      const removed = members.splice(idx, 1)[0];
      state.committeeMembers = members;
      if (Array.isArray(state.selectedCommitteeMembers)) {
        state.selectedCommitteeMembers = state.selectedCommitteeMembers.filter((m) => m !== removed);
      }
      syncCommitteeAttendeesString();
      saveUserSettings();
      saveState();
      renderCommitteeAttendees();
      renderPreview();
    });

    // 위원회 회의록 대화식 안건/내용 입력
    el.committeeAgendaTopic?.addEventListener('input', (e) => {
      state.committeeAgendaTopic = e.target.value;
      saveState();
      renderDateRecordSelector();
      renderPreview();
    });

    const addOrUpdateOpeningDialogue = () => {
      if (!Array.isArray(state.committeeDialogues)) state.committeeDialogues = [];
      const openingText = buildCommitteeOpeningText();
      const first = state.committeeDialogues[0];
      if (
        first &&
        (first.isAutoOpening ||
          (first.speaker === '교무부장' && !String(first.content || '').trim()))
      ) {
        first.speaker = '교무부장';
        first.content = openingText;
        first.isAutoOpening = true;
      } else {
        state.committeeDialogues.unshift({
          id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
          speaker: '교무부장',
          content: openingText,
          isAutoOpening: true,
        });
      }
      saveState();
      renderCommitteeDialogueEditor();
      renderPreview();
      showToast('첫 발언(교무부장)이 추가되었습니다.');
    };

    el.btnConfirmCommitteeAgenda?.addEventListener('click', addOrUpdateOpeningDialogue);

    el.committeeAgendaTopic?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addOrUpdateOpeningDialogue();
      }
    });

    const getSpeakerOptionsForRow = (idx) => {
      const checkedMembers = getSelectedCommitteeMembers();
      const opts = [...checkedMembers];
      if (!opts.includes('모두')) opts.push('모두');
      const cur = state.committeeDialogues?.[idx]?.speaker;
      if (cur && !opts.includes(cur)) opts.unshift(cur);
      return opts;
    };

    const renderSpeakerMenu = (combobox, queryText, showAll = false) => {
      const idx = Number(combobox.dataset.idx);
      const menu = combobox.querySelector('.dialogue-speaker-menu');
      if (!menu) return;
      const opts = getSpeakerOptionsForRow(idx);
      const q = String(queryText || '').trim().toLowerCase();
      const filtered = showAll || !q ? opts : opts.filter((m) => m.toLowerCase().includes(q));
      const list = filtered.length > 0 ? filtered : opts;
      menu.innerHTML = list
        .map(
          (m, i) =>
            `<button type="button" class="dialogue-speaker-option${i === 0 ? ' active' : ''}" data-value="${escapeHtml(m)}">${escapeHtml(m)}</button>`
        )
        .join('');
    };

    const closeAllSpeakerMenus = (exceptMenu = null) => {
      el.committeeDialogueList?.querySelectorAll('.dialogue-speaker-menu').forEach((m) => {
        if (m !== exceptMenu) m.classList.add('hidden');
      });
    };

    const commitSpeakerSelection = (idx, speakerVal) => {
      if (!state.committeeDialogues?.[idx]) return;
      state.committeeDialogues[idx].speaker = speakerVal;
      saveState();
      renderPreview();
    };

    let lastFocusedDialogueIdx = null;

    el.committeeDialogueList?.addEventListener('focusin', (e) => {
      const rowCard = e.target.closest('.dialogue-row-card');
      if (rowCard && el.committeeDialogueList.contains(rowCard)) {
        const idx = Number(rowCard.dataset.idx);
        if (!isNaN(idx)) lastFocusedDialogueIdx = idx;
      }
    });

    document.addEventListener('focusin', (e) => {
      if (
        !el.committeeDialogueList?.contains(e.target) &&
        e.target !== el.btnAddDialogue
      ) {
        lastFocusedDialogueIdx = null;
      }
    });

    const addDialogueRowAndFocus = () => {
      if (!Array.isArray(state.committeeDialogues)) state.committeeDialogues = [];
      const checkedMembers = getSelectedCommitteeMembers();
      const activeCard = document.activeElement?.closest?.('#committeeDialogueList .dialogue-row-card');
      let insertIdx = state.committeeDialogues.length;
      if (activeCard) {
        const idx = Number(activeCard.dataset.idx);
        if (!isNaN(idx)) insertIdx = idx + 1;
      } else if (
        lastFocusedDialogueIdx !== null &&
        lastFocusedDialogueIdx >= 0 &&
        lastFocusedDialogueIdx < state.committeeDialogues.length
      ) {
        insertIdx = lastFocusedDialogueIdx + 1;
      }
      insertIdx = Math.max(0, Math.min(insertIdx, state.committeeDialogues.length));

      state.committeeDialogues.splice(insertIdx, 0, {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        speaker: checkedMembers[0] || '모두',
        content: '',
      });
      lastFocusedDialogueIdx = insertIdx;
      saveState();
      renderCommitteeDialogueEditor();
      renderPreview();
      const newSpeakerInput = el.committeeDialogueList?.querySelector(
        `.dialogue-speaker-input[data-idx="${insertIdx}"]`
      );
      if (newSpeakerInput) {
        newSpeakerInput.focus();
        newSpeakerInput.select();
      }
    };

    el.btnAddDialogue?.addEventListener('click', addDialogueRowAndFocus);

    document.addEventListener('keydown', (e) => {
      if (!isCommitteeDocType()) return;
      if (e.altKey && !e.ctrlKey && !e.shiftKey && e.key === 'Enter') {
        e.preventDefault();
        addDialogueRowAndFocus();
      }
    });

    el.committeeDialogueList?.addEventListener('focusin', (e) => {
      if (!e.target.classList.contains('dialogue-speaker-input')) return;
      const combobox = e.target.closest('.dialogue-speaker-combobox');
      if (!combobox) return;
      const menu = combobox.querySelector('.dialogue-speaker-menu');
      closeAllSpeakerMenus(menu);
      renderSpeakerMenu(combobox, '', true);
      menu?.classList.remove('hidden');
      e.target.select();
    });

    el.committeeDialogueList?.addEventListener('focusout', (e) => {
      if (!e.target.classList.contains('dialogue-speaker-input')) return;
      const combobox = e.target.closest('.dialogue-speaker-combobox');
      if (!combobox) return;
      setTimeout(() => {
        if (!combobox.contains(document.activeElement)) {
          const menu = combobox.querySelector('.dialogue-speaker-menu');
          menu?.classList.add('hidden');
        }
      }, 120);
    });

    el.committeeDialogueList?.addEventListener('keydown', (e) => {
      if (!e.target.classList.contains('dialogue-speaker-input')) return;
      const combobox = e.target.closest('.dialogue-speaker-combobox');
      const menu = combobox?.querySelector('.dialogue-speaker-menu');
      const idx = Number(e.target.dataset.idx);
      if (!combobox || !menu) return;

      const options = Array.from(menu.querySelectorAll('.dialogue-speaker-option'));
      const activeIdx = options.findIndex((o) => o.classList.contains('active'));

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        menu.classList.remove('hidden');
        const nextIdx = options.length > 0 ? (activeIdx + 1) % options.length : -1;
        options.forEach((o, i) => o.classList.toggle('active', i === nextIdx));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        menu.classList.remove('hidden');
        const prevIdx = options.length > 0 ? (activeIdx - 1 + options.length) % options.length : -1;
        options.forEach((o, i) => o.classList.toggle('active', i === prevIdx));
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        const activeOpt = options[activeIdx >= 0 ? activeIdx : 0];
        if (activeOpt && !menu.classList.contains('hidden')) {
          const chosen = activeOpt.dataset.value;
          e.target.value = chosen;
          commitSpeakerSelection(idx, chosen);
          menu.classList.add('hidden');
          if (e.key === 'Enter') {
            e.preventDefault();
            const contentArea = el.committeeDialogueList?.querySelector(
              `.dialogue-content-input[data-idx="${idx}"]`
            );
            contentArea?.focus();
          }
        }
      } else if (e.key === 'Escape') {
        menu.classList.add('hidden');
      }
    });

    el.committeeDialogueList?.addEventListener('input', (e) => {
      if (e.target.classList.contains('dialogue-speaker-input')) {
        const combobox = e.target.closest('.dialogue-speaker-combobox');
        const idx = Number(e.target.dataset.idx);
        const val = e.target.value;
        if (combobox) {
          renderSpeakerMenu(combobox, val, false);
          combobox.querySelector('.dialogue-speaker-menu')?.classList.remove('hidden');
          const firstMatch = combobox.querySelector('.dialogue-speaker-option.active');
          const opts = getSpeakerOptionsForRow(idx);
          const q = val.trim().toLowerCase();
          if (q && firstMatch && opts.some((m) => m.toLowerCase().includes(q))) {
            commitSpeakerSelection(idx, firstMatch.dataset.value);
          } else {
            commitSpeakerSelection(idx, val.trim());
          }
        }
        return;
      }
      if (!e.target.classList.contains('dialogue-content-input')) return;
      const idx = Number(e.target.dataset.idx);
      if (state.committeeDialogues?.[idx]) {
        state.committeeDialogues[idx].content = e.target.value;
        state.committeeDialogues[idx].isAutoOpening = false;
        saveState();
        renderPreview();
      }
    });

    el.committeeDialogueList?.addEventListener('mousedown', (e) => {
      const optBtn = e.target.closest('.dialogue-speaker-option');
      if (optBtn) {
        e.preventDefault();
        const combobox = optBtn.closest('.dialogue-speaker-combobox');
        const idx = Number(combobox?.dataset.idx);
        const input = combobox?.querySelector('.dialogue-speaker-input');
        const val = optBtn.dataset.value;
        if (input) input.value = val;
        commitSpeakerSelection(idx, val);
        combobox?.querySelector('.dialogue-speaker-menu')?.classList.add('hidden');
        el.committeeDialogueList?.querySelector(`.dialogue-content-input[data-idx="${idx}"]`)?.focus();
        return;
      }
      const toggleBtn = e.target.closest('.dialogue-speaker-toggle');
      if (toggleBtn) {
        e.preventDefault();
        const combobox = toggleBtn.closest('.dialogue-speaker-combobox');
        const menu = combobox?.querySelector('.dialogue-speaker-menu');
        const input = combobox?.querySelector('.dialogue-speaker-input');
        if (!menu) return;
        const isHidden = menu.classList.contains('hidden');
        closeAllSpeakerMenus();
        if (isHidden) {
          renderSpeakerMenu(combobox, '', true);
          menu.classList.remove('hidden');
          input?.focus();
        }
      }
    });

    el.committeeDialogueList?.addEventListener('click', (e) => {
      const btn = e.target.closest('.dialogue-action-btn');
      if (!btn || !Array.isArray(state.committeeDialogues)) return;
      const idx = Number(btn.dataset.idx);
      const action = btn.dataset.action;
      if (action === 'up' && idx > 0) {
        [state.committeeDialogues[idx - 1], state.committeeDialogues[idx]] = [
          state.committeeDialogues[idx],
          state.committeeDialogues[idx - 1],
        ];
      } else if (action === 'down' && idx < state.committeeDialogues.length - 1) {
        [state.committeeDialogues[idx + 1], state.committeeDialogues[idx]] = [
          state.committeeDialogues[idx],
          state.committeeDialogues[idx + 1],
        ];
      } else if (action === 'delete') {
        if (state.committeeDialogues.length <= 1) {
          showToast('최소 1개의 발언 칸은 유지됩니다.');
          return;
        }
        state.committeeDialogues.splice(idx, 1);
      }
      saveState();
      renderCommitteeDialogueEditor();
      renderPreview();
    });

    el.btnToggleApprovalPanel?.addEventListener('click', () => {
      if (!el.approvalSettingsPanel) return;
      const willOpen = el.approvalSettingsPanel.classList.contains('hidden');
      el.approvalSettingsPanel.classList.toggle('hidden', !willOpen);
      el.btnToggleApprovalPanel.classList.toggle('active', willOpen);
      el.btnToggleApprovalPanel.setAttribute('aria-expanded', String(willOpen));
    });

    el.btnToggleAllApproval?.addEventListener('click', () => {
      const options = getApprovalRoleOptionsList();
      const selected = (state.approvalRoles || []).map((r) => String(r || '').trim()).filter(Boolean);
      const allSelected = options.length > 0 && options.every((opt) => selected.includes(opt));
      state.approvalRoles = allSelected ? [] : [...options];
      state.showApproval = state.approvalRoles.length > 0;
      saveUserSettings();
      saveState();
      renderApprovalRolesEditor();
      renderPreview();
    });

    el.approvalRoleCheckboxes?.addEventListener('change', (e) => {
      if (!e.target.classList.contains('approval-role-checkbox')) return;
      const options = getApprovalRoleOptionsList();
      const checkedSet = new Set(
        Array.from(el.approvalRoleCheckboxes.querySelectorAll('.approval-role-checkbox:checked')).map(
          (cb) => cb.value
        )
      );
      state.approvalRoles = options.filter((r) => checkedSet.has(r));
      state.showApproval = state.approvalRoles.length > 0;
      saveUserSettings();
      saveState();
      renderApprovalRolesEditor();
      renderPreview();
    });

    el.btnEditApprovalRoles?.addEventListener('click', () => {
      approvalEditMode = !approvalEditMode;
      renderApprovalRolesEditor();
    });

    el.btnDoneApprovalEdit?.addEventListener('click', () => {
      approvalEditMode = false;
      renderApprovalRolesEditor();
    });

    el.btnResetApprovalRoles?.addEventListener('click', () => {
      state.approvalRoleOptions = [...DEFAULT_APPROVAL_ROLE_OPTIONS];
      state.approvalRoles = ['담당', '부장', '교감', '교장'];
      saveUserSettings();
      saveState();
      renderApprovalRolesEditor();
      renderPreview();
      showToast('결재란 직위 목록을 기본값으로 복원했습니다.');
    });

    el.btnAddApprovalRole?.addEventListener('click', () => {
      const val = (el.inputNewApprovalRole?.value || '').trim();
      if (!val) return;
      const options = getApprovalRoleOptionsList();
      if (options.includes(val)) {
        showToast('이미 목록에 있는 직위입니다.');
        return;
      }
      options.push(val);
      state.approvalRoleOptions = options;
      state.approvalRoles = [...(state.approvalRoles || []).filter(Boolean), val];
      el.inputNewApprovalRole.value = '';
      saveUserSettings();
      saveState();
      renderApprovalRolesEditor();
      renderPreview();
    });

    el.inputNewApprovalRole?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        el.btnAddApprovalRole?.click();
      }
    });

    el.approvalEditList?.addEventListener('input', (e) => {
      if (!e.target.classList.contains('approval-edit-input')) return;
      const idx = Number(e.target.dataset.idx);
      const options = getApprovalRoleOptionsList();
      const oldName = options[idx];
      const newName = e.target.value.trim();
      if (!newName || oldName === newName) return;
      options[idx] = newName;
      state.approvalRoleOptions = options;
      state.approvalRoles = (state.approvalRoles || []).map((r) => (r === oldName ? newName : r));
      saveUserSettings();
      saveState();
      renderPreview();
    });

    el.approvalEditList?.addEventListener('click', (e) => {
      const delBtn = e.target.closest('.approval-delete-btn');
      if (!delBtn) return;
      const idx = Number(delBtn.dataset.idx);
      const options = getApprovalRoleOptionsList();
      const removed = options.splice(idx, 1)[0];
      state.approvalRoleOptions = options;
      state.approvalRoles = (state.approvalRoles || []).filter((r) => r !== removed);
      saveUserSettings();
      saveState();
      renderApprovalRolesEditor();
      renderPreview();
    });

    // 일반 안건 추가
    el.btnAddAgenda.addEventListener('click', () => {
      state.agendas.push({
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        topic: '',
        content: '',
        decision: '',
      });
      saveState();
      renderAgendaEditor();
      renderPreview();
    });

    // 일반 안건 입력 및 이동/삭제
    el.agendaList.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.idx);
      if (isNaN(idx) || !state.agendas[idx]) return;
      if (e.target.classList.contains('agenda-topic')) {
        state.agendas[idx].topic = e.target.value;
      } else if (e.target.classList.contains('agenda-content')) {
        state.agendas[idx].content = e.target.value;
      } else if (e.target.classList.contains('agenda-decision')) {
        state.agendas[idx].decision = e.target.value;
      }
      saveState();
      renderPreview();
    });

    el.agendaList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      const action = btn.dataset.action;

      if (action === 'up' && idx > 0) {
        [state.agendas[idx - 1], state.agendas[idx]] = [state.agendas[idx], state.agendas[idx - 1]];
      } else if (action === 'down' && idx < state.agendas.length - 1) {
        [state.agendas[idx + 1], state.agendas[idx]] = [state.agendas[idx], state.agendas[idx + 1]];
      } else if (action === 'delete') {
        if (state.agendas.length <= 1) {
          showToast('최소 1개의 안건 칸은 유지됩니다.');
          return;
        }
        state.agendas.splice(idx, 1);
      }
      saveState();
      renderAgendaEditor();
      renderPreview();
    });

    // 선택과목 안건 입력
    el.electiveAgendaTopic?.addEventListener('input', (e) => {
      state.electiveAgendaTopic = e.target.value;
      saveState();
      renderDateRecordSelector();
      renderPreview();
    });

    // 선택과목 엑셀 업로드
    el.inputElectiveExcel.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handleElectiveExcelUpload(file);
      e.target.value = '';
    });

    el.electiveStatusFilterPills?.addEventListener('click', (e) => {
      const btn = e.target.closest('.status-filter-btn');
      if (!btn) return;
      if (!state.electiveFilters) {
        state.electiveFilters = { grade: '', semester: '', openStatus: '' };
      }
      const nextVal = btn.dataset.statusVal || '';
      state.electiveFilters.openStatus = (state.electiveFilters.openStatus === nextVal && nextVal !== '') ? '' : nextVal;
      saveState();
      renderElectiveEditor();
      renderPreview();
    });

    // 교과군 체크박스 필터
    el.subjectGroupCheckboxes.addEventListener('change', (e) => {
      if (!e.target.classList.contains('subject-group-checkbox')) return;
      const checkedValues = Array.from(
        el.subjectGroupCheckboxes.querySelectorAll('.subject-group-checkbox:checked')
      ).map((cb) => cb.value);
      state.selectedSubjectGroups = checkedValues;
      if (state.electiveFilters) {
        state.electiveFilters.openStatus = '';
      }

      syncSubjectNameFromSelectedGroups();
      saveState();
      renderDateRecordSelector();
      renderElectiveEditor();
      renderPreview();
    });

    el.btnToggleAllGroups?.addEventListener('click', () => {
      const allGroups = getUniqueSubjectGroups();
      const allSelected =
        allGroups.length > 0 && state.selectedSubjectGroups.length === allGroups.length;
      if (allSelected) {
        state.selectedSubjectGroups = [];
      } else {
        state.selectedSubjectGroups = allGroups;
        if (state.electiveFilters) {
          state.electiveFilters.openStatus = '';
        }
      }
      syncSubjectNameFromSelectedGroups();
      saveState();
      renderDateRecordSelector();
      renderElectiveEditor();
      renderPreview();
    });

    // 선택과목 개설 확정/의견 입력 & 자동 채우기 & 설정
    el.electiveRowsEditor.addEventListener('click', (e) => {
      if (e.target.closest('#btnAutoFillOpinion')) {
        autoFillElectiveOpinions();
        return;
      }
      if (e.target.closest('#btnAutoFillSettings')) {
        autoFillSettingsOpen = !autoFillSettingsOpen;
        renderElectiveEditor();
        return;
      }
      if (e.target.closest('#btnCloseAutoFillSettings')) {
        autoFillSettingsOpen = false;
        renderElectiveEditor();
        return;
      }
      if (e.target.closest('#btnResetAutoFillConfig')) {
        state.autoFillConfig = { ...DEFAULT_AUTOFILL_CONFIG };
        state.mergeSameOpinion = false;
        saveUserSettings();
        saveState();
        renderElectiveEditor();
        renderPreview();
        showToast('자동 채우기 설정을 기본값으로 복원했습니다.');
      }
    });

    el.electiveRowsEditor.addEventListener('change', (e) => {
      if (e.target.id === 'cfgMergeSameOpinion') {
        state.mergeSameOpinion = e.target.checked;
        saveUserSettings();
        saveState();
        renderPreview();
        showToast(
          state.mergeSameOpinion
            ? '동일 협의 내용 셀 병합을 적용했습니다.'
            : '동일 협의 내용 셀 병합을 해제했습니다.'
        );
        return;
      }
      if (e.target.classList.contains('elective-status-select')) {
        const id = e.target.dataset.rowId;
        const target = state.electiveRows.find((r) => r.id === id);
        if (target) {
          if (target.originalOpenStatus === undefined) {
            target.originalOpenStatus = target.openStatus ?? '';
          }
          target.openStatus = e.target.value;
          saveState();
          renderElectiveEditor();
          renderPreview();
        }
        return;
      }
      if (e.target.classList.contains('autofill-config-input')) {
        const key = e.target.dataset.configKey;
        if (!state.autoFillConfig) state.autoFillConfig = { ...DEFAULT_AUTOFILL_CONFIG };
        state.autoFillConfig[key] =
          key === 'minCountThreshold' ? Math.max(0, parseInt(e.target.value, 10) || 0) : e.target.value;
        saveUserSettings();
        saveState();
        const hintEl = document.getElementById('autoFillHintText');
        if (hintEl) hintEl.textContent = getAutoFillHintText(getAutoFillConfig());
        return;
      }
      if (!e.target.classList.contains('elective-decision-select')) return;
      const id = e.target.dataset.rowId;
      const target = state.electiveRows.find((r) => r.id === id);
      if (target) {
        const isConsultStatus = String(target.openStatus || '').trim().includes('협의');
        if (isConsultStatus && e.target.value === '') {
          e.target.value = target.finalDecision || '개설';
          showToast("'협의' 상태 과목은 '없음(미작성)'으로 설정할 수 없습니다.");
          return;
        }
        target.finalDecision = e.target.value;
        e.target.classList.toggle('decision-open', target.finalDecision === '개설');
        e.target.classList.toggle('decision-close', target.finalDecision === '폐강');
        const rowEl = e.target.closest('tr');
        const opinionInput = rowEl?.querySelector('.elective-opinion-input');
        if (opinionInput) {
          const isUnselected = target.finalDecision === '';
          opinionInput.classList.toggle('is-unselected', isUnselected);
          opinionInput.placeholder = isUnselected
            ? "'없음(미작성)'인 경우, 다음과 같이 협의된 것으로 처리합니다.\n(개설 예정 과목: 개설  /  폐강 예정 과목: 폐강)"
            : '협의 내용 입력 (Enter로 줄바꿈)';
        }
        if (target.finalDecision === '' || target.finalDecision === '폐강') {
          target.opinion = '';
          if (opinionInput) opinionInput.value = '';
        } else if (target.finalDecision === '개설') {
          const cfg = getAutoFillConfig();
          const isClosePlanned = String(target.openStatus || '').trim().includes('폐강');
          target.opinion = isClosePlanned ? cfg.closeToOpenText : cfg.consultOpenText;
          if (opinionInput) opinionInput.value = target.opinion;
        }
        if (opinionInput) autoResizeTextarea(opinionInput);
        saveState();
        renderPreview();
        if (target.finalDecision === '폐강') {
          showCenterNotice('협의 내용을 반드시 입력해 주세요.', () => {
            if (opinionInput) opinionInput.focus();
          });
        }
      }
    });

    el.electiveRowsEditor.addEventListener('input', (e) => {
      if (e.target.classList.contains('elective-count-input')) {
        const id = e.target.dataset.rowId;
        const target = state.electiveRows.find((r) => r.id === id);
        if (target) {
          if (target.originalApplicantCount === undefined) {
            target.originalApplicantCount = target.applicantCount ?? '';
          }
          target.applicantCount = e.target.value.trim();
          e.target.classList.toggle('is-modified', isApplicantCountModified(target));
          saveState();
          renderPreview();
        }
        return;
      }
      if (e.target.classList.contains('autofill-config-input')) {
        const key = e.target.dataset.configKey;
        if (!state.autoFillConfig) state.autoFillConfig = { ...DEFAULT_AUTOFILL_CONFIG };
        state.autoFillConfig[key] =
          key === 'minCountThreshold' ? Math.max(0, parseInt(e.target.value, 10) || 0) : e.target.value;
        saveUserSettings();
        saveState();
        const hintEl = document.getElementById('autoFillHintText');
        if (hintEl) hintEl.textContent = getAutoFillHintText(getAutoFillConfig());
        return;
      }
      if (!e.target.classList.contains('elective-opinion-input')) return;
      const id = e.target.dataset.rowId;
      const target = state.electiveRows.find((r) => r.id === id);
      if (target) {
        target.opinion = e.target.value;
        autoResizeTextarea(e.target);
        saveState();
        renderPreview();
      }
    });

    // 줌 버튼 & 글씨체 선택
    el.docFontSelect?.addEventListener('change', (e) => {
      state.docFont = e.target.value;
      applyDocFont(state.docFont);
      saveUserSettings();
      saveState();
      renderPreview();
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => renderPreview());
      }
    });

    el.zoomButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        applyZoom(Number(btn.dataset.zoom));
      });
    });

    // 인쇄
    el.btnPrint.addEventListener('click', () => {
      window.print();
    });

    // 초기화 (현재 선택된 협의록 구분만 기본값으로 복원; 다른 구분의 작업은 독립 유지)
    el.btnReset.addEventListener('click', () => {
      if (!confirm('현재 선택된 날짜의 협의록 작성 내용을 초기화할까요?')) return;
      autoFillSettingsOpen = false;
      const currentType = state.docType || '선택과목 개설 논의 협의록';
      const bucket = ensureTypeRecords(currentType);
      const userSettings = loadUserSettings();
      state = buildStateForDocType(currentType, null, userSettings, bucket.activeDate);
      bucket.records[bucket.activeDate] = state;
      saveState();
      syncInputsFromState();
      updateElectiveModeUI();
      renderAgendaEditor();
      renderCommitteeDialogueEditor();
      renderElectiveEditor();
      renderPreview();
      showToast('현재 날짜 협의록을 초기화했습니다.');
    });

    // JSON 저장 경로 지정 (IndexedDB에 폴더 핸들 저장)
    const DIR_DB_NAME = 'minutes_app_handles_db';
    let rememberedDirHandle = null;

    function openHandlesDB() {
      return new Promise((resolve) => {
        if (!window.indexedDB) return resolve(null);
        const req = indexedDB.open(DIR_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('handles')) {
            db.createObjectStore('handles');
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      });
    }

    async function getSavedDirHandle() {
      if (rememberedDirHandle) return rememberedDirHandle;
      const db = await openHandlesDB();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction('handles', 'readonly');
          const req = tx.objectStore('handles').get('savedDirHandle');
          req.onsuccess = () => {
            rememberedDirHandle = req.result || null;
            resolve(rememberedDirHandle);
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }

    async function setSavedDirHandle(handle) {
      rememberedDirHandle = handle;
      if (!handle) return false;
      const db = await openHandlesDB();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction('handles', 'readwrite');
          tx.objectStore('handles').put(handle, 'savedDirHandle');
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    }

    function updateSaveDirectoryUI(dirName) {
      if (!el.btnSetSaveDirectory || !el.saveDirButtonText) return;
      if (dirName) {
        const shortName = dirName.length > 10 ? `${dirName.slice(0, 9)}…` : dirName;
        el.saveDirButtonText.textContent = `경로: ${shortName}`;
        el.btnSetSaveDirectory.classList.add('dir-active');
        el.btnSetSaveDirectory.title = `현재 지정된 폴더: [${dirName}]\n클릭하면 다른 폴더로 변경할 수 있습니다.`;
      } else {
        el.saveDirButtonText.textContent = '경로 지정';
        el.btnSetSaveDirectory.classList.remove('dir-active');
        el.btnSetSaveDirectory.title = 'JSON 파일이 저장될 폴더 경로를 지정합니다 (최초 1회 설정 시 유지)';
      }
    }

    getSavedDirHandle().then((h) => {
      if (h) updateSaveDirectoryUI(h.name);
    });

    el.btnSetSaveDirectory?.addEventListener('click', async () => {
      if (!window.showDirectoryPicker) {
        showToast('이 브라우저는 폴더 직접 지정을 지원하지 않습니다. (Chrome/Edge 권장)');
        return;
      }
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        if (dirHandle) {
          await setSavedDirHandle(dirHandle);
          updateSaveDirectoryUI(dirHandle.name);
          showToast(`저장 경로가 [${dirHandle.name}] 폴더로 지정되었습니다.`);
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          showToast('폴더 접근 권한을 얻지 못했습니다.');
        }
      }
    });

    // JSON 저장 (지정된 폴더 -> showSaveFilePicker -> 기본 다운로드 순)
    el.btnExportJson.addEventListener('click', async () => {
      const jsonStr = JSON.stringify(state, null, 2);
      const fileName = `${buildExportFileBaseName()}.json`;

      let dirHandle = await getSavedDirHandle();
      if (!dirHandle && window.showDirectoryPicker) {
        try {
          dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
          if (dirHandle) {
            await setSavedDirHandle(dirHandle);
            updateSaveDirectoryUI(dirHandle.name);
          }
        } catch (err) {
          if (err.name === 'AbortError') return;
        }
      }

      if (dirHandle && window.showDirectoryPicker) {
        try {
          if (typeof dirHandle.queryPermission === 'function') {
            let perm = await dirHandle.queryPermission({ mode: 'readwrite' });
            if (perm !== 'granted') {
              perm = await dirHandle.requestPermission({ mode: 'readwrite' });
            }
            if (perm !== 'granted') throw new Error('Permission denied');
          }
          const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(jsonStr);
          await writable.close();
          showToast(`[${dirHandle.name}] 폴더에 ${fileName} 저장 완료`);
          return;
        } catch (err) {
          console.warn('Directory write fallback:', err);
        }
      }

      if (window.showSaveFilePicker) {
        try {
          const fileHandle = await window.showSaveFilePicker({
            suggestedName: fileName,
            types: [{ description: 'JSON 백업 파일 (*.json)', accept: { 'application/json': ['.json'] } }],
          });
          const writable = await fileHandle.createWritable();
          await writable.write(jsonStr);
          await writable.close();
          showToast(`지정한 경로에 ${fileName} 저장 완료`);
          return;
        } catch (err) {
          if (err.name === 'AbortError') return;
        }
      }

      const blob = new Blob([jsonStr], { type: 'application/json' });
      triggerDownload(blob, fileName);
      showToast('JSON 파일로 저장했습니다.');
    });

    // JSON 불러오기 (지정된 폴더에서 열기 지원 -> 기본 파일 입력 폴백)
    const applyImportedJsonText = (rawText) => {
      try {
        const imported = JSON.parse(rawText);
        const importedType = imported.docType || state.docType || '선택과목 개설 논의 협의록';
        const importedDate = imported.meetingDate || getTodayISO();
        const bucket = ensureTypeRecords(importedType);
        bucket.activeDate = importedDate;
        draftStore.activeDocType = importedType;
        state = {
          ...createDefaultState(importedType),
          ...imported,
          docType: importedType,
          meetingDate: importedDate,
          autoFillConfig: {
            ...DEFAULT_AUTOFILL_CONFIG,
            ...(imported.autoFillConfig || {}),
          },
        };
        bucket.records[importedDate] = state;
        saveTypeConfig(importedType);
        saveUserSettings();
        saveState();
        syncInputsFromState();
        updateElectiveModeUI();
        renderAgendaEditor();
        renderCommitteeDialogueEditor();
        renderElectiveEditor();
        renderPreview();
        showToast('저장된 협의록을 불러왔습니다.');
      } catch {
        showToast('올바른 JSON 파일이 아닙니다.');
      }
    };

    el.btnImportJson?.addEventListener('click', async () => {
      if (window.showOpenFilePicker) {
        try {
          const dirHandle = await getSavedDirHandle();
          const pickerOpts = {
            multiple: false,
            types: [{ description: 'JSON 백업 파일 (*.json)', accept: { 'application/json': ['.json'] } }],
          };
          if (dirHandle) pickerOpts.startIn = dirHandle;
          const [fileHandle] = await window.showOpenFilePicker(pickerOpts);
          if (!fileHandle) return;
          const file = await fileHandle.getFile();
          const text = await file.text();
          applyImportedJsonText(text);
          return;
        } catch (err) {
          if (err.name === 'AbortError') return;
        }
      }
      el.inputImportJson.click();
    });

    el.inputImportJson.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      importJsonFile(file);
      e.target.value = '';
    });

    function importJsonFile(file) {
      if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
        showToast('JSON(.json) 파일만 불러올 수 있습니다.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => applyImportedJsonText(reader.result);
      reader.readAsText(file, 'utf-8');
    }

    function setupDropTarget(targetEl, onDropFile) {
      if (!targetEl) return;
      let dragDepth = 0;
      targetEl.addEventListener('dragenter', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepth++;
        targetEl.classList.add('drag-over');
      });
      targetEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        targetEl.classList.add('drag-over');
      });
      targetEl.addEventListener('dragleave', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) targetEl.classList.remove('drag-over');
      });
      targetEl.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepth = 0;
        targetEl.classList.remove('drag-over');
        const file = e.dataTransfer?.files?.[0];
        if (file) onDropFile(file);
      });
    }

    setupDropTarget(el.btnImportJson, importJsonFile);
    setupDropTarget(el.electiveUploadBox, (file) => {
      const lower = file.name.toLowerCase();
      if (!/\.(xlsx|xls|csv)$/.test(lower)) {
        showToast('엑셀(.xlsx, .xls, .csv) 파일만 업로드할 수 있습니다.');
        return;
      }
      handleElectiveExcelUpload(file);
    });

    // 화면 전체 드래그 앤 드롭 폴백 (실수로 다른 곳에 놓아도 파일 열림 방지 및 자동 처리)
    document.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.json')) {
        importJsonFile(file);
      } else if (/\.(xlsx|xls|csv)$/.test(lower)) {
        handleElectiveExcelUpload(file);
      }
    });

    // 엑셀 다운로드
    el.btnDownloadExcel.addEventListener('click', exportToExcel);

    // 관리자 / 일반 모드 전환 (비밀번호 확인)
    const updateAdminModeUI = () => {
      if (!el.btnToggleAdminMode) return;
      el.btnToggleAdminMode.classList.toggle('admin-active', isAdminMode);
      el.btnToggleAdminMode.textContent = isAdminMode
        ? '🔓 관리자 / 일반 전환'
        : '🔒 관리자 / 일반 전환';
    };

    const closeAdminModal = () => {
      if (el.adminPasswordModal) el.adminPasswordModal.classList.add('hidden');
      if (el.inputAdminPassword) el.inputAdminPassword.value = '';
      if (el.adminPasswordError) el.adminPasswordError.classList.add('hidden');
    };

    const verifyAdminPassword = (val) => {
      const s = String(val || '');
      if (s.length !== ADMIN_PASS_CODE.length) return false;
      return ADMIN_PASS_CODE.every((code, idx) => s.charCodeAt(idx) === code);
    };

    const submitAdminPassword = () => {
      const entered = el.inputAdminPassword?.value || '';
      if (verifyAdminPassword(entered)) {
        isAdminMode = true;
        closeAdminModal();
        updateAdminModeUI();
        renderElectiveEditor();
        showToast('관리자 모드로 전환되었습니다. (인원·개설 상태 수정 가능)');
      } else {
        if (el.adminPasswordError) el.adminPasswordError.classList.remove('hidden');
        if (el.inputAdminPassword) {
          el.inputAdminPassword.focus();
          el.inputAdminPassword.select();
        }
      }
    };

    el.btnToggleAdminMode?.addEventListener('click', () => {
      if (isAdminMode) {
        isAdminMode = false;
        updateAdminModeUI();
        renderElectiveEditor();
        showToast('일반 모드로 전환되었습니다.');
        return;
      }
      if (el.adminPasswordError) el.adminPasswordError.classList.add('hidden');
      if (el.inputAdminPassword) el.inputAdminPassword.value = '';
      if (el.adminPasswordModal) el.adminPasswordModal.classList.remove('hidden');
      el.inputAdminPassword?.focus();
    });

    el.btnCancelAdminPassword?.addEventListener('click', closeAdminModal);
    el.btnSubmitAdminPassword?.addEventListener('click', submitAdminPassword);
    el.inputAdminPassword?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitAdminPassword();
      } else if (e.key === 'Escape') {
        closeAdminModal();
      }
    });
    el.adminPasswordModal?.addEventListener('click', (e) => {
      if (e.target === el.adminPasswordModal) closeAdminModal();
    });

    // 인쇄 시 상단 브라우저 머리글(제목) 노출 방지 보조
    let savedDocTitleForPrint = document.title;
    window.addEventListener('beforeprint', () => {
      savedDocTitleForPrint = document.title;
      document.title = ' ';
    });
    window.addEventListener('afterprint', () => {
      document.title = savedDocTitleForPrint;
    });
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function estimateLineCount(text, charsPerLine) {
    if (!text) return 1;
    const lines = String(text).split('\n');
    return lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
  }

  function buildExportFileBaseName() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');

    let base = '';
    if (state.docType === 'custom') {
      base = (state.docTitle || '협의록').replace(/\s+/g, ' ').trim();
    } else {
      const parts = [];
      if (state.schoolYear) parts.push(`${String(state.schoolYear).trim()}학년도`);
      if (state.docType) parts.push(state.docType.trim());
      base = parts.join(' ') || '협의록';
    }
    const safeBase = base.replace(/[\\/:*?"<>|]/g, '_');
    return `${safeBase}_${y}${m}${d}_${hh}${mm}${ss}`;
  }

  // ===== ExcelJS 기반 A4 공문서 .xlsx 생성 =====
  async function exportToExcel() {
    const safeTitle = buildExportFileBaseName();

    if (!window.ExcelJS) {
      exportFallbackHtmlExcel(`${safeTitle}.xls`);
      showToast('오프라인 호환 엑셀(.xls) 파일로 다운로드했습니다.');
      return;
    }

    try {
      const wb = new window.ExcelJS.Workbook();
      const derivedOrgName = extractOrgNameFromTitle(state.appProgramTitle);
      wb.creator = derivedOrgName || '협의록 작성기';
      wb.created = new Date();

      const ws = wb.addWorksheet('협의록', {
        pageSetup: {
          paperSize: 9, // A4
          orientation: 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          margins: {
            left: 0.4,
            right: 0.4,
            top: 0.5,
            bottom: 0.5,
            header: 0.2,
            footer: 0.2,
          },
        },
      });

      const elective = isElectiveMode();
      // 24열 미세 격자(A~X) 사용: 셀을 작게 나누어 제목·결재란·각 표를 비율에 맞게 병합
      const totalCols = 24;
      ws.columns = Array.from({ length: totalCols }, () => ({ width: 4 }));

      const thinBorder = {
        top: { style: 'thin', color: { argb: 'FF1E293B' } },
        left: { style: 'thin', color: { argb: 'FF1E293B' } },
        bottom: { style: 'thin', color: { argb: 'FF1E293B' } },
        right: { style: 'thin', color: { argb: 'FF1E293B' } },
      };

      const titleBottomBorder = {
        bottom: { style: 'medium', color: { argb: 'FF000000' } },
      };

      const headerFill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE8EEF7' },
      };

      const baseFont = { name: '맑은 고딕', size: 10, color: { argb: 'FF000000' } };
      const boldFont = { ...baseFont, bold: true };

      const applyRangeStyle = (r1, c1, r2, c2, style) => {
        for (let r = r1; r <= r2; r++) {
          const row = ws.getRow(r);
          for (let c = c1; c <= c2; c++) {
            const cell = row.getCell(c);
            if (style.font) cell.font = style.font;
            if (style.fill) cell.fill = style.fill;
            if (style.border) cell.border = style.border;
            if (style.alignment) cell.alignment = style.alignment;
          }
        }
      };

      // 1행: 상단 여백
      ws.getRow(1).height = 8;

      // 2~3행: 제목 + 결재란
      const activeRoles = state.approvalRoles.map((r) => r.trim()).filter(Boolean);
      const titleText = (state.docTitle || '교과 협의록').trim();

      if (activeRoles.length > 0) {
        const approvalRoles = activeRoles.slice(0, 4);
        const roleWidthCols = 2; // 직위당 2열(폭 8)
        const approvalStartCol = totalCols - approvalRoles.length * roleWidthCols; // '결재' 세로 열 포함
        const titleEndCol = approvalStartCol - 2; // 제목과 결재란 사이 1열 여백

        ws.mergeCells(2, 1, 3, titleEndCol);
        const titleCell = ws.getCell(2, 1);
        titleCell.value = titleText;
        titleCell.font = { name: '맑은 고딕', size: 15, bold: true };
        titleCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        applyRangeStyle(3, 1, 3, titleEndCol, { border: titleBottomBorder });

        // '결재' 세로 라벨 칸
        ws.mergeCells(2, approvalStartCol, 3, approvalStartCol);
        const labelCell = ws.getCell(2, approvalStartCol);
        labelCell.value = '결\n재';
        applyRangeStyle(2, approvalStartCol, 3, approvalStartCol, {
          font: { name: '맑은 고딕', size: 9, bold: true },
          fill: headerFill,
          border: thinBorder,
          alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
        });

        approvalRoles.forEach((role, idx) => {
          const c1 = approvalStartCol + 1 + idx * roleWidthCols;
          const c2 = c1 + roleWidthCols - 1;
          ws.mergeCells(2, c1, 2, c2);
          ws.mergeCells(3, c1, 3, c2);

          ws.getCell(2, c1).value = role;
          applyRangeStyle(2, c1, 2, c2, {
            font: { name: '맑은 고딕', size: 9, bold: true },
            fill: headerFill,
            border: thinBorder,
            alignment: { horizontal: 'center', vertical: 'middle' },
          });

          ws.getCell(3, c1).value = '';
          applyRangeStyle(3, c1, 3, c2, { border: thinBorder });
        });
      } else {
        ws.mergeCells(2, 1, 3, totalCols);
        const titleCell = ws.getCell(2, 1);
        titleCell.value = titleText;
        titleCell.font = { name: '맑은 고딕', size: 15, bold: true };
        titleCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        applyRangeStyle(3, 1, 3, totalCols, { border: titleBottomBorder });
      }
      const titleLines = estimateLineCount(titleText, 24);
      ws.getRow(2).height = 24;
      ws.getRow(3).height = Math.max(44, titleLines * 22 - 18);
      ws.getRow(4).height = 10;

      // 5행~ 협의 개요 표
      let curRow = 5;
      const attendeeList = parseAttendees(state.attendees);

      const labelEndCol = 3;
      const val1Start = 4;
      const val1End = 12;
      const label2Start = 13;
      const label2End = 15;
      const val2Start = 16;
      const val2End = totalCols;

      const infoPairs = [
        ['협의 일자', formatKoreanDate(state.meetingDate, true), '장소', state.location || '-'],
      ];

      infoPairs.forEach(([l1, v1, l2, v2]) => {
        ws.mergeCells(curRow, 1, curRow, labelEndCol);
        ws.mergeCells(curRow, val1Start, curRow, val1End);
        if (label2Start !== label2End) ws.mergeCells(curRow, label2Start, curRow, label2End);
        ws.mergeCells(curRow, val2Start, curRow, val2End);

        ws.getCell(curRow, 1).value = l1;
        ws.getCell(curRow, val1Start).value = v1;
        ws.getCell(curRow, label2Start).value = l2;
        ws.getCell(curRow, val2Start).value = v2;

        applyRangeStyle(curRow, 1, curRow, labelEndCol, {
          font: boldFont,
          fill: headerFill,
          border: thinBorder,
          alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
        });
        applyRangeStyle(curRow, val1Start, curRow, val1End, {
          font: baseFont,
          border: thinBorder,
          alignment: { horizontal: 'left', vertical: 'middle', wrapText: true },
        });
        applyRangeStyle(curRow, label2Start, curRow, label2End, {
          font: boldFont,
          fill: headerFill,
          border: thinBorder,
          alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
        });
        applyRangeStyle(curRow, val2Start, curRow, val2End, {
          font: baseFont,
          border: thinBorder,
          alignment: { horizontal: 'left', vertical: 'middle', wrapText: true },
        });

        ws.getRow(curRow).height = 24;
        curRow++;
      });

      const writeFullRow = (label, value) => {
        ws.mergeCells(curRow, 1, curRow, labelEndCol);
        ws.mergeCells(curRow, val1Start, curRow, totalCols);
        ws.getCell(curRow, 1).value = label;
        ws.getCell(curRow, val1Start).value = value;
        applyRangeStyle(curRow, 1, curRow, labelEndCol, {
          font: boldFont,
          fill: headerFill,
          border: thinBorder,
          alignment: { horizontal: 'center', vertical: 'middle' },
        });
        applyRangeStyle(curRow, val1Start, curRow, totalCols, {
          font: baseFont,
          border: thinBorder,
          alignment: { horizontal: 'left', vertical: 'middle', wrapText: true },
        });
        ws.getRow(curRow).height = Math.max(24, estimateLineCount(value, 50) * 16 + 4);
        curRow++;
      };

      writeFullRow('참석자', attendeeList.length > 0 ? attendeeList.join(', ') : '-');
      writeFullRow('안건', getAgendaSummaryText());

      ws.getRow(curRow).height = 10;
      curRow++;

      // 3번 섹션
      ws.mergeCells(curRow, 1, curRow, totalCols);
      ws.getCell(curRow, 1).value = elective
        ? '▣ 선택과목 개설 및 폐강 협의 결과'
        : '▣ 협의 안건 및 내용';
      ws.getCell(curRow, 1).font = { name: '맑은 고딕', size: 11, bold: true };
      ws.getRow(curRow).height = 22;
      curRow++;

      if (elective) {
        const writeElectiveHeader = () => {
          ws.mergeCells(curRow, 1, curRow, 2);
          ws.mergeCells(curRow, 3, curRow, 7);
          ws.mergeCells(curRow, 8, curRow, 9);
          ws.mergeCells(curRow, 10, curRow, 12);
          ws.mergeCells(curRow, 13, curRow, 15);
          ws.mergeCells(curRow, 16, curRow, totalCols);
          ws.getCell(curRow, 1).value = '연번';
          ws.getCell(curRow, 3).value = '과목';
          ws.getCell(curRow, 8).value = '인원';
          ws.getCell(curRow, 10).value = '개설 상태';
          ws.getCell(curRow, 13).value = '협의 의견';
          ws.getCell(curRow, 16).value = '협의 내용';
          applyRangeStyle(curRow, 1, curRow, totalCols, {
            font: { name: '맑은 고딕', size: 9, bold: true },
            fill: headerFill,
            border: thinBorder,
            alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
          });
          ws.getRow(curRow).height = 24;
          curRow++;
        };

        const filtered = getPreviewElectiveRows();
        if (filtered.length === 0) {
          writeElectiveHeader();
          ws.mergeCells(curRow, 1, curRow, totalCols);
          ws.getCell(curRow, 1).value = '선택된 교과군 과목이 없습니다.';
          applyRangeStyle(curRow, 1, curRow, totalCols, {
            font: baseFont,
            border: thinBorder,
            alignment: { horizontal: 'center', vertical: 'middle' },
          });
          ws.getRow(curRow).height = 26;
          curRow++;
        } else {
          const isZeroApplicantRow = (row) => {
            const raw = String(row?.applicantCount ?? '').trim();
            if (!raw) return false;
            const m = raw.match(/\d+/);
            return m ? parseInt(m[0], 10) === 0 : false;
          };

          const nonZeroRows = filtered.filter((r) => !isZeroApplicantRow(r));
          const grouped = groupElectiveRowsByGradeSemester(nonZeroRows);
          grouped.forEach((termGroup, gIdx) => {
            if (gIdx > 0) {
              ws.getRow(curRow).height = 8;
              curRow++;
            }
            ws.mergeCells(curRow, 1, curRow, totalCols);
            ws.getCell(curRow, 1).value = `[${termGroup.label}]`;
            ws.getCell(curRow, 1).font = { name: '맑은 고딕', size: 10, bold: true };
            ws.getRow(curRow).height = 20;
            curRow++;

            writeElectiveHeader();

            const termStartRow = curRow;
            termGroup.rows.forEach((row, idx) => {
              ws.mergeCells(curRow, 1, curRow, 2);
              ws.mergeCells(curRow, 3, curRow, 7);
              ws.mergeCells(curRow, 8, curRow, 9);
              ws.mergeCells(curRow, 10, curRow, 12);
              ws.mergeCells(curRow, 13, curRow, 15);
              ws.mergeCells(curRow, 16, curRow, totalCols);
              ws.getCell(curRow, 1).value = idx + 1;
              ws.getCell(curRow, 3).value = row.subjectName || '-';
              ws.getCell(curRow, 8).value = row.applicantCount || '-';
              ws.getCell(curRow, 10).value = row.openStatus || '-';
              ws.getCell(curRow, 13).value = row.finalDecision || '';
              ws.getCell(curRow, 16).value = row.opinion || '-';

              applyRangeStyle(curRow, 1, curRow, totalCols, {
                font: { name: '맑은 고딕', size: 9 },
                border: thinBorder,
                alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
              });
              applyRangeStyle(curRow, 3, curRow, 7, {
                font: { name: '맑은 고딕', size: 9, bold: true, underline: isDecisionChangedSubject(row) },
                border: thinBorder,
                alignment: { horizontal: 'left', vertical: 'middle', wrapText: true },
              });
              applyRangeStyle(curRow, 8, curRow, 9, {
                font: { name: '맑은 고딕', size: 9, underline: isApplicantCountModified(row) },
                border: thinBorder,
                alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
              });
              applyRangeStyle(curRow, 16, curRow, totalCols, {
                font: { name: '맑은 고딕', size: 9 },
                border: thinBorder,
                alignment: { horizontal: 'left', vertical: 'middle', wrapText: true },
              });
              ws.getRow(curRow).height = Math.max(22, estimateLineCount(row.opinion, 20) * 15 + 6);
              curRow++;
            });

            if (state.mergeSameOpinion) {
              let rIdx = 0;
              while (rIdx < termGroup.rows.length) {
                const text = String(termGroup.rows[rIdx].opinion || '').trim();
                if (!text || text === '-') {
                  rIdx++;
                  continue;
                }
                let span = 1;
                while (
                  rIdx + span < termGroup.rows.length &&
                  String(termGroup.rows[rIdx + span].opinion || '').trim() === text
                ) {
                  span++;
                }
                if (span > 1) {
                  const r1 = termStartRow + rIdx;
                  const r2 = r1 + span - 1;
                  ws.unMergeCells(r1, 16, r1, totalCols);
                  for (let k = 1; k < span; k++) {
                    ws.unMergeCells(r1 + k, 16, r1 + k, totalCols);
                  }
                  ws.mergeCells(r1, 16, r2, totalCols);
                  applyRangeStyle(r1, 16, r2, totalCols, {
                    font: { name: '맑은 고딕', size: 9 },
                    border: thinBorder,
                    alignment: { horizontal: 'left', vertical: 'middle', wrapText: true },
                  });
                }
                rIdx += span;
              }
            }
          });
        }
      } else if (isCommitteeDocType()) {
        const dialogues =
          Array.isArray(state.committeeDialogues) && state.committeeDialogues.length > 0
            ? state.committeeDialogues
            : [{ speaker: '-', content: '등록된 회의 내용이 없습니다.' }];

        dialogues.forEach((item) => {
          ws.mergeCells(curRow, 1, curRow, 4);
          ws.mergeCells(curRow, 5, curRow, totalCols);
          ws.getCell(curRow, 1).value = `${item.speaker || '발언자'} :`;
          ws.getCell(curRow, 5).value = item.content || '-';
          applyRangeStyle(curRow, 1, curRow, 4, {
            font: boldFont,
            fill: headerFill,
            border: thinBorder,
            alignment: { horizontal: 'center', vertical: 'top', wrapText: true },
          });
          applyRangeStyle(curRow, 5, curRow, totalCols, {
            font: baseFont,
            border: thinBorder,
            alignment: { horizontal: 'left', vertical: 'top', wrapText: true },
          });
          ws.getRow(curRow).height = Math.max(24, estimateLineCount(item.content, 46) * 16 + 6);
          curRow++;
        });
      } else {
        ws.mergeCells(curRow, 1, curRow, 2);
        ws.mergeCells(curRow, 3, curRow, 8);
        ws.mergeCells(curRow, 9, curRow, 18);
        ws.mergeCells(curRow, 19, curRow, totalCols);
        ws.getCell(curRow, 1).value = '연번';
        ws.getCell(curRow, 3).value = '안건';
        ws.getCell(curRow, 9).value = '주요 협의 내용';
        ws.getCell(curRow, 19).value = '결정 사항 / 비고';
        applyRangeStyle(curRow, 1, curRow, totalCols, {
          font: boldFont,
          fill: headerFill,
          border: thinBorder,
          alignment: { horizontal: 'center', vertical: 'middle' },
        });
        ws.getRow(curRow).height = 24;
        curRow++;

        const agendasToExport =
          state.agendas.length > 0
            ? state.agendas
            : [{ topic: '-', content: '등록된 안건 없음', decision: '-' }];

        agendasToExport.forEach((item, idx) => {
          ws.mergeCells(curRow, 1, curRow, 2);
          ws.mergeCells(curRow, 3, curRow, 8);
          ws.mergeCells(curRow, 9, curRow, 18);
          ws.mergeCells(curRow, 19, curRow, totalCols);

          ws.getCell(curRow, 1).value = idx + 1;
          ws.getCell(curRow, 3).value = item.topic || '-';
          ws.getCell(curRow, 9).value = item.content || '-';
          ws.getCell(curRow, 19).value = item.decision || '-';

          applyRangeStyle(curRow, 1, curRow, 2, {
            font: boldFont,
            border: thinBorder,
            alignment: { horizontal: 'center', vertical: 'middle' },
          });
          applyRangeStyle(curRow, 3, curRow, 8, {
            font: boldFont,
            border: thinBorder,
            alignment: { horizontal: 'left', vertical: 'top', wrapText: true },
          });
          applyRangeStyle(curRow, 9, curRow, 18, {
            font: baseFont,
            border: thinBorder,
            alignment: { horizontal: 'left', vertical: 'top', wrapText: true },
          });
          applyRangeStyle(curRow, 19, curRow, totalCols, {
            font: baseFont,
            border: thinBorder,
            alignment: { horizontal: 'left', vertical: 'top', wrapText: true },
          });

          const maxLines = Math.max(
            estimateLineCount(item.topic, 18),
            estimateLineCount(item.content, 28),
            estimateLineCount(item.decision, 16)
          );
          ws.getRow(curRow).height = Math.max(30, maxLines * 16 + 8);
          curRow++;
        });
      }

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      triggerDownload(blob, `${safeTitle}.xlsx`);
      showToast('A4 공문서 양식 엑셀(.xlsx)을 다운로드했습니다.');
    } catch (err) {
      console.error(err);
      exportFallbackHtmlExcel(`${safeTitle}.xls`);
      showToast('엑셀(.xls) 파일로 다운로드했습니다.');
    }
  }

  function exportFallbackHtmlExcel(filename) {
    const docHtml = document.getElementById('a4Document').innerHTML;
    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:x="urn:schemas-microsoft-com:office:excel"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="UTF-8" />
        <style>
          table { border-collapse: collapse; width: 100%; font-family: '맑은 고딕', sans-serif; }
          th, td { border: 1px solid #1e293b; padding: 6px; font-size: 10pt; }
          th { background-color: #f1f5f9; font-weight: bold; }
        </style>
      </head>
      <body>${docHtml}</body>
      </html>
    `;
    const blob = new Blob(['\uFEFF', html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    triggerDownload(blob, filename);
  }

  // 초기화 실행
  syncInputsFromState();
  renderPreview();
  applyZoom(currentZoom);
  bindEvents();
})();
