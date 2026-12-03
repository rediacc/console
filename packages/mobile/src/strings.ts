/**
 * The bundled pages' strings (server picker and offline page) in the site's 13 locales
 * (packages/locales/site-locales.json). Everything after the picker is the server's own portal, translated there.
 * English is the source; the others are naturalized, not word for word (docs/i18n/CONVENTIONS.md).
 */

export const STRING_KEYS = [
  'title',
  'explain',
  'cloudHeading',
  'savedHeading',
  'customHeading',
  'customLabel',
  'connect',
  'checking',
  'remove',
  'errEmpty',
  'errInvalid',
  'errInsecure',
  'errUnreachable',
  'errNotRediacc',
  'errApiVersion',
  'offlineTitle',
  'offlineBody',
  'retry',
  'changeServer',
] as const;

/** One locale's strings, a value for every key in {@link STRING_KEYS}. */
export interface Strings extends Record<(typeof STRING_KEYS)[number], string> {}

const en: Strings = {
  title: 'Choose a server',
  explain:
    'Pick the Rediacc server this account lives on. Example: a company running Rediacc itself enters https://rediacc.example.com.',
  cloudHeading: 'Rediacc cloud',
  savedHeading: 'Saved servers',
  customHeading: 'Another server',
  customLabel: 'Server address',
  connect: 'Connect',
  checking: 'Checking the server…',
  remove: 'Remove',
  errEmpty: "Enter the server's address.",
  errInvalid: 'This is not a valid web address.',
  errInsecure: 'The server must use https.',
  errUnreachable: 'The server could not be reached. Check the address and the network.',
  errNotRediacc: 'No Rediacc server answered at this address.',
  errApiVersion:
    'This server runs a version the app does not support. Update the app or the server.',
  offlineTitle: 'No connection',
  offlineBody: 'The server could not be loaded. Check the network and try again.',
  retry: 'Try again',
  changeServer: 'Choose another server',
};

const de: Strings = {
  title: 'Server auswählen',
  explain:
    'Wählen Sie den Rediacc-Server, auf dem dieses Konto liegt. Beispiel: Ein Unternehmen, das Rediacc selbst betreibt, gibt https://rediacc.example.com ein.',
  cloudHeading: 'Rediacc Cloud',
  savedHeading: 'Gespeicherte Server',
  customHeading: 'Anderer Server',
  customLabel: 'Serveradresse',
  connect: 'Verbinden',
  checking: 'Server wird geprüft…',
  remove: 'Entfernen',
  errEmpty: 'Bitte die Serveradresse eingeben.',
  errInvalid: 'Das ist keine gültige Webadresse.',
  errInsecure: 'Der Server muss https verwenden.',
  errUnreachable: 'Der Server ist nicht erreichbar. Bitte Adresse und Netzwerk prüfen.',
  errNotRediacc: 'Unter dieser Adresse antwortet kein Rediacc-Server.',
  errApiVersion:
    'Dieser Server läuft mit einer Version, die die App nicht unterstützt. Bitte App oder Server aktualisieren.',
  offlineTitle: 'Keine Verbindung',
  offlineBody:
    'Der Server konnte nicht geladen werden. Bitte Netzwerk prüfen und erneut versuchen.',
  retry: 'Erneut versuchen',
  changeServer: 'Anderen Server wählen',
};

const es: Strings = {
  title: 'Elige un servidor',
  explain:
    'Elige el servidor de Rediacc donde está esta cuenta. Por ejemplo, una empresa que aloja Rediacc por su cuenta escribiría https://rediacc.example.com.',
  cloudHeading: 'Nube de Rediacc',
  savedHeading: 'Servidores guardados',
  customHeading: 'Otro servidor',
  customLabel: 'Dirección del servidor',
  connect: 'Conectar',
  checking: 'Comprobando el servidor…',
  remove: 'Quitar',
  errEmpty: 'Escribe la dirección del servidor.',
  errInvalid: 'No es una dirección web válida.',
  errInsecure: 'El servidor tiene que usar https.',
  errUnreachable: 'No se pudo contactar con el servidor. Revisa la dirección y la conexión.',
  errNotRediacc: 'En esta dirección no responde ningún servidor de Rediacc.',
  errApiVersion:
    'Este servidor usa una versión que la app no admite. Actualiza la app o el servidor.',
  offlineTitle: 'Sin conexión',
  offlineBody: 'No se pudo cargar el servidor. Revisa la conexión e inténtalo de nuevo.',
  retry: 'Reintentar',
  changeServer: 'Elegir otro servidor',
};

const fr: Strings = {
  title: 'Choisir un serveur',
  explain:
    'Sélectionnez le serveur Rediacc qui héberge ce compte. Par exemple, une entreprise qui exploite son propre Rediacc saisit https://rediacc.example.com.',
  cloudHeading: 'Cloud Rediacc',
  savedHeading: 'Serveurs enregistrés',
  customHeading: 'Autre serveur',
  customLabel: 'Adresse du serveur',
  connect: 'Se connecter',
  checking: 'Vérification du serveur…',
  remove: 'Retirer',
  errEmpty: "Saisissez l'adresse du serveur.",
  errInvalid: "Cette adresse web n'est pas valide.",
  errInsecure: 'Le serveur doit utiliser https.',
  errUnreachable: "Impossible de joindre le serveur. Vérifiez l'adresse et le réseau.",
  errNotRediacc: 'Aucun serveur Rediacc ne répond à cette adresse.',
  errApiVersion:
    "Ce serveur utilise une version que l'application ne prend pas en charge. Mettez à jour l'application ou le serveur.",
  offlineTitle: 'Pas de connexion',
  offlineBody: "Le serveur n'a pas pu être chargé. Vérifiez le réseau puis réessayez.",
  retry: 'Réessayer',
  changeServer: 'Choisir un autre serveur',
};

const ja: Strings = {
  title: 'サーバーを選択',
  explain:
    'このアカウントがある Rediacc サーバーを選んでください。例：自社で Rediacc を運用している場合は https://rediacc.example.com のように入力します。',
  cloudHeading: 'Rediacc クラウド',
  savedHeading: '保存済みのサーバー',
  customHeading: 'その他のサーバー',
  customLabel: 'サーバーのアドレス',
  connect: '接続',
  checking: 'サーバーを確認しています…',
  remove: '削除',
  errEmpty: 'サーバーのアドレスを入力してください。',
  errInvalid: '有効な Web アドレスではありません。',
  errInsecure: 'サーバーは https を使用している必要があります。',
  errUnreachable: 'サーバーに接続できません。アドレスとネットワークを確認してください。',
  errNotRediacc: 'このアドレスでは Rediacc サーバーが応答しませんでした。',
  errApiVersion:
    'このサーバーのバージョンはアプリでサポートされていません。アプリかサーバーを更新してください。',
  offlineTitle: '接続できません',
  offlineBody: 'サーバーを読み込めませんでした。ネットワークを確認して、もう一度お試しください。',
  retry: '再試行',
  changeServer: '別のサーバーを選ぶ',
};

const ar: Strings = {
  title: 'اختر خادمًا',
  explain:
    'اختر خادم Rediacc الذي يوجد عليه هذا الحساب. مثال: الشركة التي تشغّل Rediacc بنفسها تُدخل https://rediacc.example.com.',
  cloudHeading: 'سحابة Rediacc',
  savedHeading: 'الخوادم المحفوظة',
  customHeading: 'خادم آخر',
  customLabel: 'عنوان الخادم',
  connect: 'اتصال',
  checking: 'جارٍ التحقق من الخادم…',
  remove: 'إزالة',
  errEmpty: 'أدخل عنوان الخادم.',
  errInvalid: 'هذا ليس عنوان ويب صالحًا.',
  errInsecure: 'يجب أن يستخدم الخادم https.',
  errUnreachable: 'تعذّر الوصول إلى الخادم. تحقّق من العنوان والشبكة.',
  errNotRediacc: 'لم يستجب أي خادم Rediacc على هذا العنوان.',
  errApiVersion: 'يعمل هذا الخادم بإصدار لا يدعمه التطبيق. حدّث التطبيق أو الخادم.',
  offlineTitle: 'لا يوجد اتصال',
  offlineBody: 'تعذّر تحميل الخادم. تحقّق من الشبكة ثم حاول مرة أخرى.',
  retry: 'إعادة المحاولة',
  changeServer: 'اختيار خادم آخر',
};

const ru: Strings = {
  title: 'Выбор сервера',
  explain:
    'Выберите сервер Rediacc, на котором находится эта учётная запись. Например, компания со своим сервером Rediacc вводит https://rediacc.example.com.',
  cloudHeading: 'Облако Rediacc',
  savedHeading: 'Сохранённые серверы',
  customHeading: 'Другой сервер',
  customLabel: 'Адрес сервера',
  connect: 'Подключиться',
  checking: 'Проверяем сервер…',
  remove: 'Удалить',
  errEmpty: 'Введите адрес сервера.',
  errInvalid: 'Это некорректный веб-адрес.',
  errInsecure: 'Сервер должен работать по https.',
  errUnreachable: 'Не удалось связаться с сервером. Проверьте адрес и подключение к сети.',
  errNotRediacc: 'По этому адресу не отвечает сервер Rediacc.',
  errApiVersion:
    'Версия этого сервера не поддерживается приложением. Обновите приложение или сервер.',
  offlineTitle: 'Нет подключения',
  offlineBody: 'Не удалось загрузить сервер. Проверьте сеть и повторите попытку.',
  retry: 'Повторить',
  changeServer: 'Выбрать другой сервер',
};

const tr: Strings = {
  title: 'Sunucu seçin',
  explain:
    'Bu hesabın bulunduğu Rediacc sunucusunu seçin. Örneğin Rediacc’i kendi bünyesinde çalıştıran bir şirket https://rediacc.example.com adresini girer.',
  cloudHeading: 'Rediacc bulutu',
  savedHeading: 'Kayıtlı sunucular',
  customHeading: 'Başka bir sunucu',
  customLabel: 'Sunucu adresi',
  connect: 'Bağlan',
  checking: 'Sunucu kontrol ediliyor…',
  remove: 'Kaldır',
  errEmpty: 'Sunucu adresini girin.',
  errInvalid: 'Bu geçerli bir web adresi değil.',
  errInsecure: 'Sunucunun https kullanması gerekir.',
  errUnreachable: 'Sunucuya ulaşılamadı. Adresi ve ağ bağlantısını kontrol edin.',
  errNotRediacc: 'Bu adreste yanıt veren bir Rediacc sunucusu yok.',
  errApiVersion:
    'Bu sunucu, uygulamanın desteklemediği bir sürümü çalıştırıyor. Uygulamayı veya sunucuyu güncelleyin.',
  offlineTitle: 'Bağlantı yok',
  offlineBody: 'Sunucu yüklenemedi. Ağ bağlantısını kontrol edip tekrar deneyin.',
  retry: 'Tekrar dene',
  changeServer: 'Başka sunucu seç',
};

const zh: Strings = {
  title: '选择服务器',
  explain:
    '请选择此账户所在的 Rediacc 服务器。例如，自行部署 Rediacc 的公司可输入 https://rediacc.example.com。',
  cloudHeading: 'Rediacc 云',
  savedHeading: '已保存的服务器',
  customHeading: '其他服务器',
  customLabel: '服务器地址',
  connect: '连接',
  checking: '正在检查服务器…',
  remove: '移除',
  errEmpty: '请输入服务器地址。',
  errInvalid: '这不是有效的网址。',
  errInsecure: '服务器必须使用 https。',
  errUnreachable: '无法连接到服务器。请检查地址和网络。',
  errNotRediacc: '此地址上没有 Rediacc 服务器响应。',
  errApiVersion: '此服务器运行的版本不受本应用支持。请更新应用或服务器。',
  offlineTitle: '无网络连接',
  offlineBody: '无法加载服务器。请检查网络后重试。',
  retry: '重试',
  changeServer: '选择其他服务器',
};

const et: Strings = {
  title: 'Vali server',
  explain:
    'Vali Rediacci server, kus see konto asub. Näiteks ettevõte, kes käitab Rediacci ise, sisestab https://rediacc.example.com.',
  cloudHeading: 'Rediacci pilv',
  savedHeading: 'Salvestatud serverid',
  customHeading: 'Muu server',
  customLabel: 'Serveri aadress',
  connect: 'Ühenda',
  checking: 'Serverit kontrollitakse…',
  remove: 'Eemalda',
  errEmpty: 'Sisesta serveri aadress.',
  errInvalid: 'See ei ole kehtiv veebiaadress.',
  errInsecure: 'Server peab kasutama https-i.',
  errUnreachable: 'Serveriga ei saanud ühendust. Kontrolli aadressi ja võrguühendust.',
  errNotRediacc: 'Sellel aadressil ei vasta ükski Rediacci server.',
  errApiVersion: 'Selle serveri versiooni rakendus ei toeta. Uuenda rakendust või serverit.',
  offlineTitle: 'Ühendus puudub',
  offlineBody: 'Serverit ei õnnestunud laadida. Kontrolli võrguühendust ja proovi uuesti.',
  retry: 'Proovi uuesti',
  changeServer: 'Vali teine server',
};

const ko: Strings = {
  title: '서버 선택',
  explain:
    '이 계정이 있는 Rediacc 서버를 선택하세요. 예: Rediacc를 직접 운영하는 회사라면 https://rediacc.example.com처럼 입력합니다.',
  cloudHeading: 'Rediacc 클라우드',
  savedHeading: '저장된 서버',
  customHeading: '다른 서버',
  customLabel: '서버 주소',
  connect: '연결',
  checking: '서버를 확인하는 중…',
  remove: '삭제',
  errEmpty: '서버 주소를 입력하세요.',
  errInvalid: '올바른 웹 주소가 아닙니다.',
  errInsecure: '서버는 https를 사용해야 합니다.',
  errUnreachable: '서버에 연결할 수 없습니다. 주소와 네트워크를 확인하세요.',
  errNotRediacc: '이 주소에서 응답하는 Rediacc 서버가 없습니다.',
  errApiVersion: '이 서버의 버전은 앱에서 지원하지 않습니다. 앱이나 서버를 업데이트하세요.',
  offlineTitle: '연결 없음',
  offlineBody: '서버를 불러오지 못했습니다. 네트워크를 확인한 후 다시 시도하세요.',
  retry: '다시 시도',
  changeServer: '다른 서버 선택',
};

const pt: Strings = {
  title: 'Escolha um servidor',
  explain:
    'Escolha o servidor Rediacc em que esta conta está. Por exemplo, uma empresa que roda o próprio Rediacc digita https://rediacc.example.com.',
  cloudHeading: 'Nuvem Rediacc',
  savedHeading: 'Servidores salvos',
  customHeading: 'Outro servidor',
  customLabel: 'Endereço do servidor',
  connect: 'Conectar',
  checking: 'Verificando o servidor…',
  remove: 'Remover',
  errEmpty: 'Digite o endereço do servidor.',
  errInvalid: 'Este não é um endereço web válido.',
  errInsecure: 'O servidor precisa usar https.',
  errUnreachable: 'Não foi possível acessar o servidor. Confira o endereço e a rede.',
  errNotRediacc: 'Nenhum servidor Rediacc respondeu neste endereço.',
  errApiVersion:
    'Este servidor usa uma versão que o app não suporta. Atualize o app ou o servidor.',
  offlineTitle: 'Sem conexão',
  offlineBody: 'Não foi possível carregar o servidor. Confira a rede e tente de novo.',
  retry: 'Tentar de novo',
  changeServer: 'Escolher outro servidor',
};

const it: Strings = {
  title: 'Scegli un server',
  explain:
    'Seleziona il server Rediacc su cui si trova questo account. Ad esempio, un’azienda che gestisce Rediacc in proprio inserisce https://rediacc.example.com.',
  cloudHeading: 'Cloud Rediacc',
  savedHeading: 'Server salvati',
  customHeading: 'Altro server',
  customLabel: 'Indirizzo del server',
  connect: 'Connetti',
  checking: 'Verifica del server in corso…',
  remove: 'Rimuovi',
  errEmpty: "Inserisci l'indirizzo del server.",
  errInvalid: 'Questo non è un indirizzo web valido.',
  errInsecure: 'Il server deve usare https.',
  errUnreachable: "Impossibile raggiungere il server. Controlla l'indirizzo e la rete.",
  errNotRediacc: 'A questo indirizzo non risponde alcun server Rediacc.',
  errApiVersion:
    "Questo server usa una versione non supportata dall'app. Aggiorna l'app o il server.",
  offlineTitle: 'Nessuna connessione',
  offlineBody: 'Impossibile caricare il server. Controlla la rete e riprova.',
  retry: 'Riprova',
  changeServer: 'Scegli un altro server',
};

export const STRINGS: Readonly<Record<string, Strings>> = {
  en,
  de,
  es,
  fr,
  ja,
  ar,
  ru,
  tr,
  zh,
  et,
  ko,
  pt,
  it,
};

/** The best locale for a BCP 47 tag list (`navigator.languages`), falling back to English. */
export function pickLocale(tags: readonly string[]): string {
  for (const tag of tags) {
    const base = tag.toLowerCase().split('-')[0] ?? '';
    if (base in STRINGS) return base;
  }
  return 'en';
}

export function stringsFor(tags: readonly string[]): Strings {
  return STRINGS[pickLocale(tags)] ?? en;
}
