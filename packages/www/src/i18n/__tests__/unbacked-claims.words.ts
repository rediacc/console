/**
 * The words by which `unbacked-claims.test.ts` finds five promises in the languages of the site, as stems of a regular
 * expression. A clause has to hold two of them, and a word such as "can" or "not" takes the finding back. Few sure
 * stems on purpose: a promise in other words is missed, and an honest sentence is left alone. Every language has bad
 * and harmless sentences beside it in `unbacked-claims.controls.json`.
 */
export type Claim = 'seconds' | 'saved' | 'everyBackup' | 'hotline' | 'response';

interface Words {
  /** "back online", "seconds", and a verb of a server that only sends something. */
  seconds: { online: string; unit: string; not?: string };
  /** "every change", "saved" and what makes it a log line or a setting; "no change" and "lost". */
  saved: { every: string; saved: string; not: string; none: string; lost: string };
  /** "every backup", "tested", and "can" or "by hand". */
  everyBackup: { every: string; tested: string; not: string };
  hotline: string;
  /** "guaranteed", "answer", and "not". */
  response: { guaranteed: string; answer: string; not: string };
}

/** Turkish puts a comma behind the subject, so there the whole sentence is one clause. */
const COMMA_BINDS = new Set(['tr']);

export const WORDS: Readonly<Record<string, Words>> = {
  ar: {
    seconds: { online: 'الإنترنت|أونلاين|تعاود العمل|نعيدك', unit: 'ثاني|ثوان' },
    saved: {
      every: 'كل تغيير|كل التغييرات',
      saved: 'تُحفظ|يُحفظ|يحفظ',
      not: 'الإعدادات',
      none: 'لن يضيع أي|لا يضيع أي',
      lost: 'تعديل|تغيير',
    },
    everyBackup: {
      every: 'كل نسخة احتياطية|لكل نسخة',
      tested: 'تجريبي|نختبر|تُختبر|فحص',
      not: 'يمكن|يدوي',
    },
    hotline: 'خط ساخن|خط الطوارئ|الخط الساخن',
    response: { guaranteed: 'مضمون|نضمن', answer: 'استجابة|الرد', not: 'لا يضمن|ليس' },
  },
  bg: {
    seconds: { online: 'онлайн|отново работ', unit: 'секунд' },
    saved: {
      every: 'всяка промяна|всички промени',
      saved: 'запазва|записва веднага|запазват',
      not: 'настройк|дневник',
      none: '(?:нито една|никоя) промяна',
      lost: 'губи',
    },
    everyBackup: {
      every: 'всяко (?:резервно|архивно) копие',
      tested: 'пробно|тества',
      not: 'може|ръчно',
    },
    hotline: 'гореща линия|горещата линия|спешния ни телефон',
    response: { guaranteed: 'гарантира', answer: 'отговор|реакция', not: 'не гарант|гаранция' },
  },
  cs: {
    seconds: { online: 'online|poběží|v provozu', unit: 'sekund' },
    saved: {
      every: 'každá změna|všechny změny|žádná změna',
      saved: 'uloží|ukládá se|uložena',
      not: 'nastavení',
      none: 'žádná změna',
      lost: 'neztrat',
    },
    everyBackup: {
      every: '(?:každé|každou|každá|každý) záloh',
      tested: 'zkušební|testuj|ověřuj',
      not: 'lze|ručně|můžete',
    },
    hotline: 'nouzová linka|nouzovou linku|pohotovostní link|krizová linka',
    response: { guaranteed: 'garant|zaruč', answer: 'odezv|odpověď|reakc', not: 'nezaruč|není' },
  },
  da: {
    seconds: { online: 'online|systemer igen|i drift', unit: 'sekund' },
    saved: {
      every: 'hver ændring|alle ændringer',
      saved: 'gemmes|bliver gemt|sikres',
      not: 'indstilling|gem alle',
      none: 'ingen ændring',
      lost: 'tabt',
    },
    everyBackup: {
      every: 'hver(?: eneste)? (?:sikkerhedskopi|backup)|hver (?:sikkerhedskopi|backup)',
      tested: 'testgendan|testet|afprøv',
      not: 'kan |manuelt',
    },
    hotline: 'nødhotline|akutnummer|nødtelefon',
    response: { guaranteed: 'garant', answer: 'svar|reaktions', not: 'intet|ikke|ingen' },
  },
  de: {
    seconds: { online: 'online|laufen ihre systeme', unit: 'sekunden' },
    saved: {
      every: 'jede änderung|alle änderungen',
      saved: 'gesichert|gespeichert',
      not: 'einstellung',
      none: 'keine änderung',
      lost: 'verloren',
    },
    everyBackup: {
      every: '(?:jedem|jedes|jede) (?:backup|sicherung)|bei jedem backup',
      tested: 'test|geprüft|probe',
      not: 'kann|können|von hand|manuell',
    },
    hotline: 'notfall-?hotline|notrufnummer|notfallnummer',
    response: { guaranteed: 'garanti', answer: 'reaktionszeit|antwort', not: 'kein|nicht' },
  },
  el: {
    seconds: { online: 'online|λειτουργούν ξανά', unit: 'δευτερόλεπτ' },
    saved: {
      every: 'κάθε αλλαγή|όλες οι αλλαγές',
      saved: 'αποθηκεύ',
      not: 'ρύθμισης|ρυθμίσ',
      none: 'καμία αλλαγή',
      lost: 'χάνεται|χαθεί',
    },
    everyBackup: {
      every: 'κάθε αντίγραφο|κάθε αντιγράφου|κάθε backup',
      tested: 'δοκιμαστικ|δοκιμάζ|ελέγχ',
      not: 'μπορείτε|μπορεί|χειροκίνητ|με το χέρι',
    },
    hotline: 'γραμμή έκτακτης|γραμμή επειγόντων|ανοιχτή γραμμή',
    response: { guaranteed: 'εγγυ', answer: 'απόκρισης|απάντηση', not: 'δεν |όχι' },
  },
  es: {
    seconds: { online: 'en línea|online|vuelven a funcionar|recuperamos', unit: 'segundos' },
    saved: {
      every: 'cada cambio|todos los cambios|cambios guardados',
      saved: 'guarda|guardan',
      not: 'ajuste|configuración|guarde |guarda los',
      none: 'ningún cambio',
      lost: 'pierde',
    },
    everyBackup: {
      every: 'cada (?:copia|backup)',
      tested: 'prueba|probamos|se prueban|verificamos|restauramos|restauración de muestra',
      not: 'se puede|puede |a mano|manual',
    },
    hotline: 'línea de emergencia|línea directa|teléfono de urgencia|teléfono de emergencia',
    response: { guaranteed: 'garantiz', answer: 'respuesta', not: 'no garant|no se garant' },
  },
  et: {
    seconds: { online: 'töökorras|võrku|töötavad taas|töötab taas', unit: 'sekund' },
    saved: {
      every: 'iga muudatus|kõik muudatused',
      saved: 'salvestatakse|salvestub',
      not: 'seade|logi',
      none: 'ükski muudatus',
      lost: 'kaduma|kao',
    },
    everyBackup: {
      every: 'iga varukoopia',
      tested: 'taastamist|proovitaaste|testi|kontrolli',
      not: 'saab|saad |käsitsi',
    },
    hotline: 'hädaabiliin|hädaabinumb|hädaabi telefon|kuum liin',
    response: { guaranteed: 'garanteeri', answer: 'reageerimis|vastus', not: 'ei garant|mitte' },
  },
  fi: {
    seconds: { online: 'verkkoon|toimivat taas|verkossa taas', unit: 'sekun', not: 'lähet' },
    saved: {
      every: 'jokainen muutos|kaikki muutokset',
      saved: 'tallen',
      not: 'asetuks|lokiin',
      none: 'yksikään muutos',
      lost: 'katoa|häviä',
    },
    everyBackup: {
      every: 'jokaise(?:lle|sta|n|lla) varmuuskopio|jokainen varmuuskopio',
      tested: 'testipalaut|koepalaut|testat|kokeil|testaamme',
      not: 'voi |voidaan|käsin',
    },
    hotline: 'hätänumero|päivystysnumero|hätäpuhelin',
    response: { guaranteed: 'taattu|taatut|takaa', answer: 'vaste|vastauk', not: 'ei takaa|eivät' },
  },
  fr: {
    seconds: { online: 'en ligne|rétablissons|refonctionnent', unit: 'secondes' },
    saved: {
      every: 'chaque modification|chaque changement|toutes les modifications',
      saved: 'enregistrée?s?|sauvegardée?s?|capturée',
      not: 'paramètre|réglage|journal',
      none: 'aucun changement|aucune modification',
      lost: 'perdu',
    },
    everyBackup: {
      every: 'chaque sauvegarde',
      tested: 'test|vérifi|essai',
      not: 'peut|pouvez|à la main|manuel',
    },
    hotline: "ligne d['’]urgence|numéro d['’]urgence|hotline d['’]urgence",
    response: { guaranteed: 'garanti', answer: 'réponse', not: "ne garanti|n'est|pas une" },
  },
  hr: {
    seconds: { online: 'online|ponovno rade', unit: 'sekund' },
    saved: {
      every: 'svaka (?:se )?promjena|sve promjene',
      saved: 'sprema|spremaju|sačuva|pohranjuje',
      not: 'postavk|dnevnik',
      none: 'nijedna (?:se )?promjena',
      lost: 'gubi',
    },
    everyBackup: {
      every: 'svak(?:oj|u|a|e|om)(?: se)? (?:sigurnosn|kopij)',
      tested: 'probn|testira|provjerava',
      not: 'može|možete|ručno',
    },
    hotline: 'dežurna linija|broj za hitne|telefonska linija za hitne|vruća linija',
    response: {
      guaranteed: 'zajamčen|jamčimo|garant',
      answer: 'odgovor|odziv',
      not: 'nije|nisu|ne jamč',
    },
  },
  hu: {
    seconds: { online: 'online|ismét működ|újra működ', unit: 'másodperc' },
    saved: {
      every: 'minden (?:egyes )?(?:változ|módosít)',
      saved: 'mentjük|mentődik|mentésre|mentve|elment',
      not: 'beállítás|napló',
      none: 'egyetlen (?:módosítás|változás|változtatás)',
      lost: 'vész el|veszik el',
    },
    everyBackup: {
      every: 'minden(?: egyes)? (?:biztonsági )?mentés',
      tested: 'próba|teszt|ellenőriz',
      not: 'lehet|kézzel|bármely|indítható',
    },
    hotline: 'forródrót|ügyeleti számunk|ügyeleti vonal|segélyvonal',
    response: { guaranteed: 'garantál', answer: 'válasz', not: 'nem garant' },
  },
  id: {
    seconds: { online: 'online|berjalan kembali|berfungsi kembali|berjalan lagi', unit: 'detik' },
    saved: {
      every: 'setiap perubahan|semua perubahan',
      saved: 'disimpan|tersimpan',
      not: 'pengaturan|log',
      none: 'tidak ada perubahan',
      lost: 'hilang',
    },
    everyBackup: {
      every: 'setiap cadangan|setiap backup',
      tested: 'uji|mengetes|diuji|dites',
      not: 'dapat|bisa|manual',
    },
    hotline:
      'hotline darurat|telepon darurat|saluran darurat|nomor darurat|saluran telepon darurat',
    response: {
      guaranteed: 'menjamin|terjamin|dijamin',
      answer: 'respons|jawaban',
      not: 'tidak menjamin|bukan',
    },
  },
  it: {
    seconds: {
      online: 'online|di nuovo operativ|tornano a funzionare|ripartono|funzionano di nuovo',
      unit: 'secondi',
    },
    saved: {
      every: 'ogni modifica|tutte le modifiche',
      saved: 'salvat|salva ',
      not: 'impostazion|registro',
      none: 'nessuna modifica',
      lost: 'pers[ao]|perde',
    },
    everyBackup: {
      every: 'ogni (?:singolo )?backup|ciascun backup',
      tested: 'ripristino di (?:prova|test)|testat|testiamo|collaud|verifichiamo|verificato',
      not: 'può|puoi|possono|a mano|manual',
    },
    hotline: 'hotline di emergenza|linea di emergenza|numero di emergenza',
    response: { guaranteed: 'garanti', answer: 'rispost', not: 'non garanti' },
  },
  ja: {
    seconds: { online: 'オンライン|復旧|復帰|再び稼働', unit: '[0-9０-９] ?秒', not: '送信' },
    saved: {
      every: '(?:すべての|あらゆる|どの)変更|変更は(?:その場|すべて|即座|発生)|変更が(?:発生|生じ)',
      saved: '保存',
      not: '設定|監査',
      none: '変更が失われ',
      lost: 'ありません|ない',
    },
    everyBackup: {
      every: '(?:すべての|(?<!ほとん)どの|毎回の)バックアップ',
      tested: 'テスト|試験|検証|試し|サンプル復元',
      not: 'できます|手動|可能',
    },
    hotline: '緊急(?:時)?ホットライン|緊急ダイヤル|緊急電話',
    response: {
      guaranteed: '保証',
      answer: '応答時間|回答|応答',
      not: 'ありません|なりません|ではな',
    },
  },
  ko: {
    seconds: {
      online: '온라인|다시 (?:작동|가동|돌아)|복구',
      unit: '[0-9] ?초',
      not: '보냅|보내|늘',
    },
    saved: {
      every: '모든 변경|변경 ?(?:사항)?(?:은|이) (?:발생|즉시|생기)',
      saved: '저장|백업',
      not: '설정|로그',
      none: '어떤 변경',
      lost: '사라지지|잃',
    },
    everyBackup: {
      every: '모든 백업|백업마다|각 백업|매번',
      tested: '테스트|시험|샘플 복원|시범 복원',
      not: '수 있|직접|수동',
    },
    hotline: '긴급 핫라인|긴급 전화|비상 전화|응급 전화',
    response: { guaranteed: '보장|보증', answer: '응답|답변|대응 시간', not: '않|아니|없' },
  },
  lt: {
    seconds: {
      online: 'prisijung|internet|vėl veik|veiks vėl|vėl online|tinkle',
      unit: 'sekund',
      not: 'išsiun|siunč',
    },
    saved: {
      every: 'kiekvien\\p{L}+ (?:pa)?keitim|visi (?:pa)?keitimai',
      saved: 'išsaugomas|išsaugomi|įrašomas|įrašomi',
      not: 'nustatym|žurnal|audit',
      none: 'joks (?:pa)?keitimas',
      lost: 'nedingsta|neprarand',
    },
    everyBackup: {
      every: 'kiekvien\\p{L}+ (?:atsargin\\p{L}+ )?kopij',
      tested: 'bandom|testuoj|tikrin|išband',
      not: 'galima|galite|rank',
    },
    hotline: 'avarinė linija|avarinę liniją|skubios pagalbos numer|skubios pagalbos linija',
    response: { guaranteed: 'garantuo', answer: 'atsak|reagav', not: 'negarantuo|ne garant' },
  },
  lv: {
    seconds: { online: 'tiešsaist|atkal darb|tīklā', unit: 'sekun' },
    saved: {
      every: 'katr[aus] izmaiņ|visas izmaiņas|katras izmaiņas',
      saved: 'saglabā',
      not: 'iestatījum|žurnāl',
      none: 'neviena izmaiņa',
      lost: 'nepazūd|nepazud',
    },
    everyBackup: {
      every: 'katr\\p{L}+ (?:rezerves )?kopij',
      tested: 'izmēģinājum|pārbaudīt|pārbaudām|testē|parauga atjaun',
      not: 'var |manuāl',
    },
    hotline: 'ārkārtas tālru|avārijas līnij|avārijas tālru',
    response: { guaranteed: 'garantē', answer: 'atbild|reaģēšan', not: 'negarantē|nevis' },
  },
  nl: {
    seconds: { online: 'online|systemen draaien|draaien weer', unit: 'seconden' },
    saved: {
      every: 'elke wijziging|alle wijzigingen|iedere wijziging',
      saved: 'opgeslagen|bewaard',
      not: 'instelling|logboek',
      none: 'nooit (?:meer )?een wijziging|geen (?:enkele )?wijziging',
      lost: 'kwijt|verloren',
    },
    everyBackup: {
      every: '(?:elke|iedere) (?:back-up|backup)',
      tested: 'proef|getest|testen|test',
      not: 'kan |kunt|handmatig',
    },
    hotline: 'noodhotline|noodlijn|noodnummer',
    response: {
      guaranteed: 'gegarandeerd|garander',
      answer: 'reactietijd|antwoord',
      not: 'geen|niet',
    },
  },
  pl: {
    seconds: { online: 'online|do działania|znów rusz|znów dział|znowu dział', unit: 'sekund' },
    saved: {
      every: 'każd[aąey] zmian|wszystkie zmiany',
      saved: 'zapisywana|zapisana|zapisujemy',
      not: 'ustawie|dziennik',
      none: 'żadna zmiana',
      lost: 'ginie|przepad',
    },
    everyBackup: {
      every: 'każd\\p{L}+ kopi',
      tested: 'próbn|testuj|testow|sprawdz',
      not: 'można|możesz|ręczn',
    },
    hotline: 'infolinia alarmowa|całodobowa infolinia|numer alarmowy|linia alarmowa',
    response: {
      guaranteed: 'gwarant',
      answer: 'odpowied|reakcji',
      not: 'nie gwarant|nie są|nie daje',
    },
  },
  pt: {
    seconds: {
      online: 'online|voltam a funcionar|de novo a funcionar|voltar a funcionar',
      unit: 'segundos',
    },
    saved: {
      every: 'cada alteração|todas as alterações',
      saved: 'guardad|gravad',
      not: 'definiç|registo',
      none: 'nenhuma alteração',
      lost: 'perde',
    },
    everyBackup: {
      every: 'cada (?:cópia|backup)',
      tested: 'teste|testam|testad|testada',
      not: 'pode|à mão|manual',
    },
    hotline: 'linha de emergência|linha de urgência|linha direta|número de emergência',
    response: { guaranteed: 'garanti', answer: 'resposta', not: 'não garant|não é' },
  },
  ro: {
    seconds: { online: 'online|funcționează din nou|repornesc', unit: '(?:de )?secunde' },
    saved: {
      every: 'fiecare modificare|fiecare schimbare|toate modificările',
      saved: 'salvat|salvează',
      not: 'setări|setare|jurnal',
      none: 'nicio modificare|nicio schimbare',
      lost: 'pierde',
    },
    everyBackup: {
      every: 'fiecare (?:backup|copie)|fiecărui backup|fiecărei copii',
      tested: 'probă|test',
      not: 'poate|puteți|manual',
    },
    hotline:
      'linie telefonică de urgență|numărul nostru de urgență|linie de urgență|număr de urgență',
    response: { guaranteed: 'garant', answer: 'răspuns', not: 'nu garant|nu sunt|nu este' },
  },
  ru: {
    seconds: {
      online: 'онлайн|снова (?:за)?работ|в строй|в строю|восстанавливаем вас|в сеть',
      unit: 'секунд',
    },
    saved: {
      every: 'каждое изменение|все изменения',
      saved: 'сохраня|сохранен',
      not: 'настро|журнал',
      none: 'ни одно изменение',
      lost: 'теряется|пропад',
    },
    everyBackup: {
      every: 'кажд\\p{L}+ (?:резервн\\p{L}+ )?(?:копи|бэкап)',
      tested: 'пробн|тестир|проверя|тестов',
      not: 'можно|вручную|может',
    },
    hotline: 'горячая линия|горячую линию|аварийный номер|линия экстренной',
    response: { guaranteed: 'гаранти', answer: '(?<!со)ответ|реакции', not: 'не гарант|а не' },
  },
  sk: {
    seconds: {
      online: 'online|znova (?:bež|pobež|fung)|opäť (?:bež|fung|pobež)',
      unit: 'sekúnd|sekund',
    },
    saved: {
      every: 'každá zmena|všetky zmeny|žiadna zmena',
      saved: 'uloží|ukladá|uložen',
      not: 'nastaven|denník',
      none: 'žiadna zmena',
      lost: 'nestrat',
    },
    everyBackup: {
      every: '(?:každ\\p{L}+) záloh',
      tested: 'skúšobn|testuj|overuj',
      not: 'možno|ručne|môžete|dá sa',
    },
    hotline: 'pohotovostná linka|pohotovostnú linku|núdzové číslo|núdzová linka',
    response: { guaranteed: 'garant|zaruč', answer: 'odozv|odpoveď|reakci', not: 'nezaruč|nie je' },
  },
  sl: {
    seconds: { online: 'splet|online|spet deluj|znova deluj|ponovno deluj', unit: 'sekund' },
    saved: {
      every: 'vsaka sprememba|vse spremembe|vsako spremembo',
      saved: 'shrani|shranjen|shranimo',
      not: 'nastavit|dnevnik|preden|shranite',
      none: 'nobena sprememba',
      lost: 'izgub',
    },
    everyBackup: {
      every: 'vsak\\p{L}* (?:varnostn\\p{L}+ )?kopij|vsaki varnostni|vsako varnostno',
      tested: 'poskusn|preizkus|testir|preverimo|vzorčno',
      not: 'mogoče|lahko|ročno',
    },
    hotline: 'dežurna telefonska|dežurna številka|linijo za nujne|linija za nujne|telefon za nujne',
    response: {
      guaranteed: 'zajamčen|jamčimo|garant',
      answer: 'odziv|odgovor',
      not: 'niso|\\bni |ne jamč',
    },
  },
  sv: {
    seconds: {
      online: 'online|igång igen|i drift igen|uppe igen|system igen',
      unit: 'sekunder',
      not: 'skickar',
    },
    saved: {
      every: 'varje ändring|alla ändringar',
      saved: 'sparas',
      not: 'inställning|logg',
      none: 'ingen ändring',
      lost: 'förlorad|förloras',
    },
    everyBackup: {
      every: 'varje (?:enskild )?(?:säkerhetskopia|backup)',
      tested: 'test|prov',
      not: 'kan |manuellt|för hand',
    },
    hotline: 'jourtelefon|akutnummer|nödhotline|jourlinje|journummer|akuttelefon',
    response: { guaranteed: 'garanter', answer: 'svar|respons', not: 'ingen|inte' },
  },
  th: {
    seconds: { online: 'ออนไลน์|กลับมา(?:ทำงาน|ใช้งาน)', unit: 'วินาที', not: 'ส่ง' },
    saved: {
      every: 'ทุกการเปลี่ยนแปลง|การเปลี่ยนแปลงทุก|การเปลี่ยนแปลงทั้งหมด',
      saved: 'บันทึก|ถูกเก็บ',
      not: 'การตั้งค่า|บันทึกการตรวจสอบ|ก่อน|คอนฟิก|พอร์ทัล',
      none: 'ไม่มีการเปลี่ยนแปลง',
      lost: 'สูญหาย|หายไป',
    },
    everyBackup: {
      every: 'ข้อมูลสำรองทุก|ข้อมูลสำรองแต่ละ|ทุกข้อมูลสำรอง|ทุกการสำรอง',
      tested: 'ทดลอง|ทดสอบ',
      not: 'ได้(?!รับ)|เอง',
    },
    hotline: 'สายด่วน|สายฉุกเฉิน',
    response: { guaranteed: 'รับประกัน', answer: 'ตอบ', not: 'ไม่' },
  },
  tr: {
    seconds: {
      online: 'çevrimiçi|yeniden çalış|tekrar çalış|yeniden ayağa',
      unit: 'saniye',
      not: 'gönder',
    },
    saved: {
      every: 'her değişiklik|tüm değişiklikler|değişiklikler anında',
      saved: 'kaydedil|kaydolur',
      not: 'ayar|günlü',
      none: 'hiçbir değişiklik',
      lost: 'kaybolm',
    },
    everyBackup: {
      every: 'her (?:bir )?yede',
      tested: 'deneme|test edil|test ed|örnek (?:bir )?geri yükle',
      not: 'elle |manuel|yapabilir|edebilir|başlatabilir',
    },
    hotline: 'acil (?:destek|yardım|durum) hattı|acil hat\\b',
    response: { guaranteed: 'garanti', answer: 'yanıt', not: 'değil|garantisi' },
  },
  zh: {
    seconds: { online: '恢复|重新上线|上线|重新运行', unit: '[0-9] ?秒', not: '发送' },
    saved: {
      every: '(?:每次|每一?[次个处项]|所有)(?:更改|变更|修改|改动)',
      saved: '保存',
      not: '设置|日志|关闭',
      none: '(?:任何|没有任何)(?:改动|更改|变更|修改)',
      lost: '丢失',
    },
    everyBackup: {
      every: '(?:每个|每一?[次份个])备份|所有备份',
      tested: '测试|试恢复|抽样恢复|演练|启动来验证',
      not: '可以|手动',
    },
    hotline: '应急热线|紧急热线|应急电话|紧急电话',
    response: { guaranteed: '保证', answer: '响应时间|答复|回复', not: '不能|并非|不保证' },
  },
  'zh-Hant': {
    seconds: { online: '恢復|重新上線|上線|重新運作', unit: '[0-9] ?秒', not: '傳送' },
    saved: {
      every: '(?:每次|每一?[次個處項筆]|所有)(?:更改|變更|修改|更動)',
      saved: '儲存|保存',
      not: '設定|記錄檔|日誌|關閉',
      none: '(?:任何|沒有任何)(?:改動|更改|變更|修改)',
      lost: '遺失|丟失',
    },
    everyBackup: {
      every: '(?:每個|每一?[次份個])備份|所有備份',
      tested: '測試|試還原|抽樣還原|演練',
      not: '可以|可手動|手動',
    },
    hotline: '緊急熱線|緊急電話|緊急專線',
    response: { guaranteed: '保證', answer: '回應時間|答覆|回覆', not: '不能|並非|不保證|不是' },
  },
};

const SENTENCE = /[.!?;:\n|。！？；：]+/;
const CLAUSE = /[.!?;:\n|。！？；：،，]+|, | - /;

const has = (clause: string, stem: string) => new RegExp(stem, 'iu').test(clause);
const both = (clause: string, one: string, other: string, not?: string) =>
  has(clause, one) && has(clause, other) && !(not && has(clause, not));
// Some languages write the number and the unit as one word, and their stem holds the digit itself.
const time = (unit: string) => (unit.startsWith('[') ? unit : `\\d+ ?(?:${unit})`);

const MAKES: Readonly<Record<Claim, (words: Words, clause: string) => boolean>> = {
  seconds: ({ seconds: w }, clause) => both(clause, w.online, time(w.unit), w.not),
  saved: ({ saved: w }, clause) =>
    both(clause, w.every, w.saved, w.not) || both(clause, w.none, w.lost),
  everyBackup: ({ everyBackup: w }, clause) => both(clause, w.every, w.tested, w.not),
  hotline: ({ hotline }, clause) => has(clause, hotline),
  response: ({ response: w }, clause) => both(clause, w.guaranteed, w.answer, w.not),
};

/** The promises that a text of a language makes. */
export function promisesIn(lang: string, text: string): Claim[] {
  const words = WORDS[lang];
  if (!words) throw new Error(`${lang} has no words for the promises the product does not back`);
  const clauses = text.split(COMMA_BINDS.has(lang) ? SENTENCE : CLAUSE);
  return (Object.keys(MAKES) as Claim[]).filter((claim) =>
    clauses.some((clause) => MAKES[claim](words, clause))
  );
}
