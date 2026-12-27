param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot),
  [string]$ReleaseIndex = '',
  [switch]$PolicySelfTest
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression

function Fail([string]$Message) {
  throw "PUBLIC INDEPENDENCE TEST FAIL: $Message"
}

function Decode-Utf8Base64([string]$Value) {
  [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($Value))
}

function Get-LatestReleaseIndex([string]$ProjectPath) {
  $candidate = Get-ChildItem -LiteralPath $ProjectPath -Filter 'RELEASE_INDEX_????-??-??.json' -File |
    Sort-Object LastWriteTime, Name |
    Select-Object -Last 1
  if ($null -eq $candidate) { Fail "No RELEASE_INDEX_YYYY-MM-DD.json under $ProjectPath" }
  return $candidate.FullName
}

$formerEmployerName = Decode-Utf8Base64 'KD860JzQkNCh0JrQntCcfE1BU0NPTXzQnEHQoUNPTXzQo9CmXHMr0JzQkNCh0JrQntCcKQ=='
$roleOrAffiliation = Decode-Utf8Base64 'KD860L/RgNC10L/QvtC00LDQstCw0YLQtdC7XHB7TH0qfNGB0L7RgtGA0YPQtNC90LjQulxwe0x9KnzRjdC60YHQv9C10YDRglxwe0x9KnzQu9C10LrRgtC+0YBccHtMfSp80LjQvdGB0YLRgNGD0LrRgtC+0YBccHtMfSp80YDQsNCx0L7RgtCwKD860Y580Lt80LvQsHzQu9C4KXzRgdC70YPQttC4KD860Lt80LvQsHzQu9C4KXzRgNCw0LHQvtGC0L7QtNCw0YLQtdC70YxccHtMfSp80LzQtdGB0YLQvlxzK9GA0LDQsdC+0YLRi3xlbXBsb3llZXxpbnN0cnVjdG9yfGxlY3R1cmVyfGV4cGVydHx3b3JrZWR8ZW1wbG95ZWR8ZW1wbG95ZXJ8YWZmaWxpYXRcdyop'
$authorshipOrOwnership = Decode-Utf8Base64 'KD860LDQstGC0L7RgFxwe0x9KnzQv9GA0LDQstC+0L7QsdC70LDQtNCw0YLQtdC7XHB7TH0qfNCy0LvQsNC00LXQu9C10YZccHtMfSp80L/QvtC00LPQvtGC0L7QstC70LXQvVxwe0x9KnzRgNCw0LfRgNCw0LHQvtGC0LDQvVxwe0x9KnzRgdC+0LfQtNCw0L1ccHtMfSp8wql8Y29weXJpZ2h0fGF1dGhvcmVkfHByZXBhcmVkfGRldmVsb3BlZHxjcmVhdGVkfG93bmVkKQ=='
$reverseAttribution = Decode-Utf8Base64 'KD860YDQsNCx0L7RgtC+0LTQsNGC0LXQu9GMXHB7TH0qfNC80LXRgdGC0L5ccyvRgNCw0LHQvtGC0Yt80LDQstGC0L7RgFxwe0x9KnzQv9GA0LDQstC+0L7QsdC70LDQtNCw0YLQtdC7XHB7TH0qfNCy0LvQsNC00LXQu9C10YZccHtMfSp8ZW1wbG95ZXJ8YXV0aG9yfG93bmVyfGNvcHlyaWdodFxzK2hvbGRlcik='
$brandingLead = Decode-Utf8Base64 'KD860LvQvtCz0L7RgtC40L9ccHtMfSp80YTQuNGA0LzQtdC90L1ccHtMfSpccyvRgdGC0LjQu1xwe0x9KnzQsdGA0LXQvdC00LjRgNC+0LLQsNC9XHB7TH0qfG9mZmljaWFsXHMrKD86Y291cnNlfGxlY3R1cmV8bWF0ZXJpYWwpfGxvZ298YnJhbmRpbmcp'
$retiredIdentity = Decode-Utf8Base64 'KD860KPQptCR0Jh80J3QntCjXHMr0JTQn9CefNCh0YLQsNGA0L7QutCw0LvRg9C20YHQutC+0LVccyvRiNC+0YHRgdC1fDI4MC0wMS0wNik='
$publicResource = Decode-Utf8Base64 'KD860LrRg9GA0YFccHtMfSp80LvQtdC60YbQuFxwe0x9KnzQvNCw0YLQtdGA0LjQsNC7XHB7TH0qfNGB0LDQudGCXHB7TH0qfGNvdXJzZXxsZWN0dXJlfHRyYWluaW5nXHMrbWF0ZXJpYWxzP3x3ZWJzaXRlKQ=='
$resourceConnector = Decode-Utf8Base64 'KD860LrQvtC80L/QsNC90LgoPzrQuHzRjyl8Ynl8b2Yp'
$ownershipRelation = Decode-Utf8Base64 'KD860L/RgNC40L3QsNC00LvQtdC20LjRgnzQvtGC0L3QvtGB0LjRgtGB0Y9ccyvQunxiZWxvbmdzXHMrdG98b3duZWRccytieSk='
$clauseGap = '[^.!?;]{0,100}'
$forbiddenClaimPatterns = @(
  [pscustomobject]@{ pattern = "(?is)$roleOrAffiliation$clauseGap$formerEmployerName"; why = 'personal role or affiliation' },
  [pscustomobject]@{ pattern = "(?is)$authorshipOrOwnership$clauseGap(?:by\s+)?$formerEmployerName"; why = 'authorship or ownership' },
  [pscustomobject]@{ pattern = "(?is)$formerEmployerName[^.!?;]{0,60}$reverseAttribution"; why = 'reverse attribution claim' },
  [pscustomobject]@{ pattern = "(?is)$brandingLead$clauseGap$formerEmployerName"; why = 'branding claim' },
  [pscustomobject]@{ pattern = "(?is)$publicResource(?:\s+$resourceConnector)?\s+$formerEmployerName"; why = 'resource attributed to former employer' },
  [pscustomobject]@{ pattern = "(?is)$formerEmployerName(?:'s)?\s+$publicResource"; why = 'former-employer resource label' },
  [pscustomobject]@{ pattern = "(?is)$publicResource[^.!?;]{0,50}$ownershipRelation[^.!?;]{0,20}$formerEmployerName"; why = 'resource ownership claim' },
  [pscustomobject]@{ pattern = "(?is)$retiredIdentity"; why = 'retired contact or legal identity' }
)
$forbiddenBrandedFileNames = @(
  (Decode-Utf8Base64 'KD9pKShefC8pKD86bG9nb1stXy4gXSooPzptYXNjb2180LzQsNGB0LrQvtC8KXwoPzptYXNjb2180LzQsNGB0LrQvtC8KVstXy4gXSooPzpsb2dvfGJyYW5kfGJyYW5kaW5nfGxldHRlcmhlYWR8dGVtcGxhdGV80LvQvtCz0L7RgtC40L980LHRgNC10L3QtHzRiNCw0LHQu9C+0L0pKSg/OlstXy4gL118JCk=')
)

# These SHA-256 values identify former-employer logos/backgrounds and the six
# retired branded VKR slide/thumbnail JPGs. Matching bytes protects direct URLs
# and nested Office/ZIP content even after an HTML reference has been removed.
$forbiddenHashes = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
@(
  '9969676d6bf86f114b1d9b4a06b11d0bf5a7ca319df603d2a3fd494d2ebf1fa2',
  '49137f9ce8b6ddd2806daa1576884e8fd0539bda724eccdf9dc5ac2b979f7d17',
  '3e2297ac5b5d9858e23782b7fe5c7a616d770128df999f3765c8ca67e01c4311',
  '1206d0daa1de064ee881a7f63c05ba824d047e057c423c7e513e863dd64d393c',
  '284482990cba7f331572ebea2f8a98dde900aa5432c32ab0a7428e83fd33b6d8',
  '053dcabf7cdf2b90c1a17bb8e784622bdfcd9b644a318f9136704d6032b06e14',
  '29903ed8a2fb5d4d2bc2f04cce7e7a0a518efd1aacbbbe8bdafedaf4d1169d63',
  'fd487f72c6b891514fc3a9c371d4b98d170049be57fac7d419befb157fdef68e',
  'ea0e1d060d2fe0e941800a581c6a9a579c7c268eef9dc975edd26690a4bf1ca7',
  '77239f856e1cfe3f8d1d961195655517abe156888ef718858bfb1efe0363252e'
) | ForEach-Object { [void]$forbiddenHashes.Add($_) }

# These retired artifacts must never become public again. Unlike the reviewed
# PDF hash allowlist below, this path-level denylist survives byte changes and
# therefore fails closed if a regenerated copy is accidentally staged.
$forbiddenReleasePaths = @(
  '(?i)(^|/)materials/From_Working_Code_to_Shippable_Product\.pdf$',
  '(?i)(^|/)downloads/day-01/(?:lab-results|participant-materials|program-and-environment)(?:/|$)',
  '(?i)(^|/)(?:\.env(?:\.[^/]*)?|id_rsa|id_ed25519)$',
  '(?i)(^|/)[^/]+\.(?:db|sqlite|sqlite3)(?:-journal|-shm|-wal)?$',
  '(?i)(^|/)[^/]+\.(?:orig|key|pem|pfx|p12|kdbx|log|exe|dll|msi)$'
)

$textExtensions = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
@('.html', '.htm', '.md', '.markdown', '.txt', '.json', '.jsonld', '.css', '.js', '.mjs', '.svg', '.xml', '.yml', '.yaml', '.csv') |
  ForEach-Object { [void]$textExtensions.Add($_) }

# Public PDFs do not expose source text through the archive API. Their
# manually reviewed SHA-256 values are pinned here; a new or changed PDF fails
# closed until its text and visual provenance have been reviewed explicitly.
$reviewedPdfHashes = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
@(
  'b876810b65c3ac2d64fee2a073ec7e8d85d8e0cfc8169b11f0c15b52f56fc598', # 5485-1: 24-slide author presentation; all rendered slides, text and attribution reviewed
  '7c1178b7ccadd333d128c2c7e7fc277124ae0a0b77cb905428edda705fbfbd46', # 5485-1: author lecture, 30 pages; text, private-reference scan and rendered pages reviewed
  '1ae56bae929b9e80d846698c16b230b137c77a203b48753ad2d07f08bc8beb17', # KAPO: supplied first-edition draft; text, figures and source provenance reviewed
  '238100d6d232f111246b4eea29bb7fb9102c7a8c5bbbf724c5fef5d21c13811c', # DAST: aflpp_fuzzing_windows10_student.pdf
  '5abb71c1b4b54fb4a8739d61aaa52e524a8ee68c2f1a7b0c8e195e80e16d6daa', # DAST: dynamic-analysis-explanatory-note.pdf
  'fa5bacb49ac953d583fd0ec40ec75097df0d66e3e671c01839c75fe98a1d4801', # DAST: dynamic-analysis-national-standard-draft.pdf
  '76d12f77a882846331853b11401fb27eefda2033a5044e4a58f45f2c03b578ac', # DAST: fuzzing_bug_fix_demo.pdf
  '964f43477085729e85e8d9f66d8aca70680e5f5c56f0cd11aba887336da3324b', # DAST: gost-r-56939-2024.pdf
  '20221d577e40c2cac9deb60abac8f31e3817229261403069d3db12f1c6468369', # DAST: gost-r-71207-2024.pdf
  '33e1168151f9611a501cfc0279208d77725a1988b41d2663e87ba8e0360c64fe', # DAST: libfuzzer_main_cpp_student.pdf
  'cc4b09421ed7c63d47b5348def7a944a78ab2a4b245778c9580cea7f4343ac18', # DAST: pns-dynamic-analysis.pdf
  '5637fc29cb8f3c61ed22bd429e6cdbd7ac7f99cb31876f14b3edf2c6b394dde7',
  '251c5d734a73b94ac43577e2a7234bedd943f2b172461cdbd45ac043304e19ef',
  '2826c15b97cc7ffeada52f2000a4b0712a7cf4a81a38d7ba4087de350049c350',
  '40651600b2550513231ab481323f1a510f47770e29c46344c8a7bb686aa1dfd5',
  '68f68afa6cc90068000a41673862fdf68303938cb0409df838e99c580d89380b',
  '7096c79b69bdb842d81de5947a118befbb8e70a4f3e2593aaf07ad27c28ff31a',
  'c31b9bb34a5476bcefdcf65c7e6537bfa9fce23666eff4152a6a77f28e17a657',
  'dda92267f335ca0a2a61d7d0bee65a2cd792b77b3eb8480a8bbddc208bf7b686',
  'f27cd06b0195a08983927b30f6dccb0c744f26bb57239577a7f04aeaff81c18c',
  'fb5169743783b44c95df5072489c471ff6bbcd350b271ffe60873188e01e0744',
  '5dcb0309b8018f07f7b7d4e0abb7a1364260c5800605d87b435995e3da6ca871', # kamaz-ai: YCodex-установка-и-первый-запуск.pdf - author course advice built from the reviewed source; facts checked, no personal data of listeners
  'a90df695335842ca66f82b4a8cec53c55be2f885f504be2539936d8380418618', # kamaz-ai: День-1-Источники-дня.pdf - author print of the day sources page; text checked against the published sources MD
  'd42bab545f89de2f66dda58507a01780a54c5b615bc28a32e2dd2cebdf38f6aa', # kamaz-ai: День-1-Рабочая-тетрадь-итогового-проекта.docx - reviewed course workbook
  '15a9a147058a1854e3ddbb6364c9efa51ed969390d4b2276d62179a1b7aff74c', # kamaz-ai: День-1-Рабочая-тетрадь-итогового-проекта.pdf - course workbook exported by Word from the reviewed DOCX; text checked against the workbook source
  'ed212dce24af0084b1b5009224451001d752e3b5a8b69b01ddbabd9306c53e82', # kamaz-ai: День-1-Слайды-Тема-1.1-Модели-и-сервисы.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  'c68a630660a6f288d042e164c847b57c14f91ea7bbc16f13b7f3feb69f7ca8ec', # kamaz-ai: День-1-Слайды-Тема-1.1-Модели-и-сервисы.pptx - author slides built from the reviewed deck source
  '7ffd7a0a918b2e30b3d50143ebe243696688edc296b0f5754ca2e8f99269c0aa', # kamaz-ai: День-1-Слайды-Тема-1.2-Запросы.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  '35912d2e662fa3ec0d00b95009c930898a55bc98cb7b7ad942828c25ba212c13', # kamaz-ai: День-1-Слайды-Тема-1.2-Запросы.pptx - author slides built from the reviewed deck source
  'aa8ed3e5a7af2f22cb21b6aeac34715d0675dfe77d199539ab6ff3d568d8b1d5', # kamaz-ai: День-2-Письмо-поставщика-со-скрытой-строкой.docx - fictional supplier letter for the hidden-instruction exercise
  'd941d159e64e339f1c99c251fcd2c01b699d2c5b7dbe2000eaf17edd7bc7f391', # kamaz-ai: День-2-Слайды-Тема-2.1-Защита-информации.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  '25ce219c339560ab5d15672397f09af9c7929c57db7aca9125df8e0c010489a8', # kamaz-ai: День-2-Слайды-Тема-2.1-Защита-информации.pptx - author slides built from the reviewed deck source
  '12b3a27831dcb41a0601c7928b33f9c78a2b2a12282376a06a52405c758f7f35', # kamaz-ai: День-2-Слайды-Тема-2.2-Техническая-документация.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  '04395bcbe74f083e9852261a744d0468f84f847486eacd68ec5ad828633366a6', # kamaz-ai: День-2-Слайды-Тема-2.2-Техническая-документация.pptx - author slides built from the reviewed deck source
  '282b743977fba49f9bd9a09874251f2d870c0d604442e1bc1d12d54587e59ccb', # kamaz-ai: День-3-Слайды-Тема-3.1-Поиск-решений.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  '28e8114a56558d538e0cd059d1a346d7a20d3ca83a252101f793e89c7085d292', # kamaz-ai: День-3-Слайды-Тема-3.1-Поиск-решений.pptx - author slides built from the reviewed deck source
  '77a20517a6fbb20c1549110930279e90d76fe70baa731d6fabb6eb8962c7cbda', # kamaz-ai: День-3-Слайды-Тема-3.2-Анализ-отказов.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  '94af061885ab20804d2d26163bf2755a6a8fffe0242f42a34274f1488ba33f34', # kamaz-ai: День-3-Слайды-Тема-3.2-Анализ-отказов.pptx - author slides built from the reviewed deck source
  '038eb3514d95efba5dc38fb2ceaaf3256e94161d7c761dfa83ec141c5342c824', # kamaz-ai: День-4-Агент-AutoClaw-деловой-ответ.pdf - author PDF of the AutoClaw agent guide handed out in class; text read and checked against the published MD
  'ef9e372b229b49061e1d734104e14eea3cc4f2bfe3e226c879a62d013a781259', # kamaz-ai: День-4-Слайды-Тема-4.1-Расчёты.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  'e24d6e748310eb45e66de30b9e0083bd234e20817f73e8c55ba2aa83708bf9c9', # kamaz-ai: День-4-Слайды-Тема-4.1-Расчёты.pptx - author slides built from the reviewed deck source
  '6e6bad3fe720da45019b283a22f522c3c97b48b217260a759a73951a26a4ae62', # kamaz-ai: День-4-Слайды-Тема-4.2-Испытания.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  '153aa4baeac55a912c766ad45526a555ceb8d1859d797699abb07c8e0a8bfa9c', # kamaz-ai: День-4-Слайды-Тема-4.2-Испытания.pptx - author slides built from the reviewed deck source
  '3a58e163e5fb91706aa2102daee2e8da6c3079587206364e56d468a06ff4c9e2', # kamaz-ai: День-5-Слайды-Тема-5.1-Инструменты.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  '94db6b14e08473582688e19e3cf6691e2a9daa2c1bc0c6714b827fb6231fc81e', # kamaz-ai: День-5-Слайды-Тема-5.1-Инструменты.pptx - author slides built from the reviewed deck source
  'aa439bead26d58f6bd16310c19029d2873289fe2c494dc5d0a80e4d3c62f6608', # kamaz-ai: День-5-Слайды-Тема-5.2-Свой-сценарий.pdf - author slides exported by PowerPoint from the reviewed PPTX deck; text checked against the deck source
  'e7611ea556c1a6c6d0482bfbb5c0c37f285a25529f52a1684ebe1fc2a9d74450', # kamaz-ai: День-5-Слайды-Тема-5.2-Свой-сценарий.pptx - author slides built from the reviewed deck source
  'e61b5dd97e63d32566aa44aa39b88d7c2468b792d1d8927602b056f3264b27cb', # kamaz-ai: Практические-советы-по-применению-ИИ-в-РФ.docx - author course advice built from the reviewed source; facts checked, no personal data of listeners
  'd4de81d1180aeb69e42efaeaf84ab4e19cbf83065bb5cf5b31006f79f8b3066d', # kamaz-ai: Практические-советы-по-применению-ИИ-в-РФ.pdf - author course advice built from the reviewed source; facts checked, no personal data of listeners
  'd42bab545f89de2f66dda58507a01780a54c5b615bc28a32e2dd2cebdf38f6aa', # kamaz-ai: Рабочая-тетрадь-итогового-проекта.docx - reviewed course workbook
  '26e2a0c01d7973a85e38d954bc16b202231c6dd20282fb5f4b5dc2574b226e93', # kamaz-ai: Рабочая-тетрадь-образец-заполнения.docx - sample filled course workbook (easter egg); text checked, no personal data
  '14081820fca9265c8f9aea8fa9bd5d1c5dec42674dcb096834a48b883bcab221', # kamaz-ai: Рабочая-тетрадь-образец-заполнения.pdf - sample filled course workbook (easter egg); text checked, no personal data
  '6e180aa3ea66695a31fe011842b30103806c40837051c87ac574ac12d82a2f8e', # seclab: materials/answers.pdf reviewed course PDF
  '9cc2c683f200c5917ff4e0493324cdc94614f31bcc9cea94334fdb130f75564e', # seclab: materials/extra.pdf reviewed student exercises, three pages
  '6940c01cb566f1b3ae43bc8a8559a58f18b5927c204a71e107f4c372f531a99a', # seclab: materials/handout.pdf reviewed course PDF
  '40ac3a7fe929aa78fe71110341c778f477b431f2f606accc082a3806597cea90', # seclab: materials/memo.pdf reviewed course PDF
  '92147c3b78d4f2fb50f502f9fe9eb0fa1b11acdf03156cbb814ad06907fecc53', # seclab: materials/notes.pdf reviewed course PDF
  '4ec1792c6b9864ee06ea5880a8e4e81816315bff06ca1cd026bcacb5bbb1e6e8', # seclab: materials/slides.pdf reviewed course PDF
  '11568e3cf7108dc6c6ce4ccbe6943b6a706b7d4563f1133e9ad967132d0e719d', # seclab: materials/student-slides.pdf reviewed course PDF
  'b37cf426f7bc99e772513a60476aa450c40dd6f1f436cb7fb1f937dac94822b7', # isprasopen-2026-day-01: files/uns-2026.pdf speaker deck as distributed by the conference
  'd6049cfcd19473aac3c8cf5b537c326dee0ccded744a49286b85cfea70e4dd47', # isprasopen-2026-day-01: files/fstec-2026.pdf speaker deck as distributed by the conference
  '0c1491b6114fa6401650808ca03be478fbc7b22ba1bb26d587440b655008759f', # isprasopen-2026-day-01: files/standarty-rbpo-2026.pdf speaker deck as distributed by the conference
  '36c365d0f265f63c5cddb6dd79388fdd4352354d1ff2caf0eee90fcd1cca6a57', # isprasopen-2026-day-02: files/appsec-solution-2026.pdf speaker deck as distributed to participants
  'ec4b50f7b5cd775ed44f4920f6f2d74a30de29b74e87d58620db9410adef431a', # isprasopen-2026-day-02: files/axiom-jdk-2026.pdf speaker deck as distributed to participants
  'c6cb0798fbfe14d27dc8ffb4491b25180c35395231696b39f029f24bd111a8ec', # isprasopen-2026-day-02: files/bft-2026.pdf speaker deck as distributed to participants
  '9c43266c9d9ad42b028c369add2b157acadc95a92d90f17107c5c478b9594507', # isprasopen-2026-day-02: files/codescoring-2026.pdf speaker deck as distributed to participants
  '2f6d868a45cce4853ec25b62337928442d1c7ef1a46e4e2f21685bdecb2589ee', # isprasopen-2026-day-02: files/diasoft-2026.pdf speaker deck as distributed to participants
  'be360960561fbda04b88dc172dc65e71cf02ec1cbadceb32cdf4c04978b0232d', # isprasopen-2026-day-02: files/digital-design-2026.pdf speaker deck as distributed to participants
  '6382592a799f794a12a92e66e9c06c58b3892436f7575c1f8bc69e9830c42c35', # isprasopen-2026-day-02: files/infowatch-2026.pdf speaker deck as distributed to participants
  'ab1c7622ffdaaae2d9f5f6b08e3705fd2ab2647d775a7eff3b56a02236ecf723', # isprasopen-2026-day-02: files/kaspersky-2026.pdf speaker deck as distributed to participants
  'ddd10d15e54d07916315fe311b35ad80f8ed109c2ce7777e248ae4da7fdd8523', # isprasopen-2026-day-02: files/ksb-2026.pdf speaker deck as distributed to participants
  '4baab9a84b7c3d7c193d5e421759a7fedb4f86ebe7c92f6d4d3ec23010a3e7ca', # seclab: materials/security-functions.pdf reviewed student reference on security functions
  '8af389f4005fbd83e9308875de2f3f891bc6217dea5ab4e406610364c28bf21c', # reverse: materials/handout.pdf reviewed student handout
  '4f7d3b1d57d0ef6144ebee4a022c147f50b9731a556c4505b4d0d10a805398dd', # reverse: materials/slides.pdf reviewed lecture slides, two lectures
  'b9c10da2a6ee15d5db876240f5dbf3d9b7c94f3996520be14d19538bdb5a9e58', # fstec-sdlc: files/selfcheck.pdf reviewed self-check questions
  'f7779d5aa7fcd4e4174d3ed9b035aeaa270b11b12fb1c9dd53303319415d3aee', # fstec-sdlc: files/slides-1.pdf reviewed lesson slides, author Vitaliy Pikov
  '55ef38ff117161bd87443f764d142c0984b53b0ee9f52048613bb43e18911166', # fstec-sdlc: files/slides-2.pdf reviewed lesson slides, author Vitaliy Pikov
  '284645baf61876d2c8d3ab74f2844731da7ca37e577d2e5028906c846447517f', # fstec-sdlc: files/slides-3.pdf reviewed lesson slides, author Vitaliy Pikov
  'a1dd7588cfb92b7b41715fcc620589aa3f8147647879df859376f3e688c12eab', # fstec-sdlc: files/slides-4.pdf reviewed lesson slides, author Vitaliy Pikov
  '86528b51bcb0ccb9438e8cd2fe1395e9acde77d641d992321248e21da5a1cc3a', # fstec-sdlc: files/teacher-plan.pdf reviewed teacher plan with answers
  '0a660209ff98645e1409384d7f7a1a6960c9197b445befea60087105c73e8295', # fstec-sdlc: files/workbook.pdf reviewed student workbook
  'c0b938ef0e20c26bbabbfb810ac62a0404eb7d4b61c16fe9ce5b77489d60be8c', # kapo: lesson/files/slides-1.pdf reviewed lesson slides, author Vitaliy Pikov
  '6216c28c14fa4f12c717d0d18c55432797fbdd7a8f3f7e2ae3f00f930199c190', # kapo: lesson/files/slides-2.pdf reviewed lesson slides, author Vitaliy Pikov
  'c6d429ab5598d79442f5d55872672ccc10f1d0cbdde74c628e275f03527a3db5', # kapo: lesson/files/slides-3.pdf reviewed lesson slides, author Vitaliy Pikov
  '2fe39fa9af0cd9741a7ad2d61caf202f572574e75439cd9cf650bc652d37ff15', # kapo: lesson/files/slides-4.pdf reviewed lesson slides, author Vitaliy Pikov
  '619a8a58c6df813d583c6e44d18b71f1f727178f2578b0fa1a44fb7cb0bb6746', # kapo: lesson/files/teacher-plan.pdf reviewed teacher plan with answers
  '24d949e8838112e142c65cbc85e84212b61cc77050fc232be68f63662259a0c7', # kapo: lesson/files/workbook.pdf reviewed student workbook
  'dcf82f953b06037630793b28d76ceb87820690f0c79448947382354c19d71959' # rubin: rubin-seminar-v005.pdf - author seminar slides v.005, all 94 slides incl. hidden reserve and sources, exported by PowerPoint from the published PPTX (title date removed); sources checked, no personal data of third parties
) | ForEach-Object { [void]$reviewedPdfHashes.Add($_) }

$failures = [System.Collections.Generic.List[string]]::new()

function Add-Failure([string]$Message) {
  if ($script:failures.Count -lt 250) { $script:failures.Add($Message) }
}

function Find-ForbiddenFormerEmployerClaim([string]$Content) {
  $normalized = [regex]::Replace([regex]::Replace($Content, '<[^>]+>', ' '), '\s+', ' ')
  foreach ($rule in $script:forbiddenClaimPatterns) {
    $match = [regex]::Match($normalized, [string]$rule.pattern)
    if ($match.Success) {
      return [pscustomobject]@{ match = $match.Value; why = [string]$rule.why }
    }
  }
  return $null
}

function Test-ForbiddenBrandedFileName([string]$EntryName) {
  foreach ($pattern in $script:forbiddenBrandedFileNames) {
    if ($EntryName -match $pattern) { return $true }
  }
  return $false
}

function Test-PublicHtmlPrefix([string]$Content) {
  return $Content -match '(?is)(?:<\?xml\b[^>]*>\s*)?(?:<!doctype\b[^>]*>\s*)?<html\b'
}

function Get-Sha256Hex([System.IO.Stream]$InputStream) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    return ([System.BitConverter]::ToString($sha.ComputeHash($InputStream))).Replace('-', '').ToLowerInvariant()
  } finally {
    $sha.Dispose()
  }
}

function Test-TextEntry([System.IO.Compression.ZipArchiveEntry]$Entry, [string]$DisplayPath) {
  $extension = [System.IO.Path]::GetExtension($Entry.FullName)
  $isKnownText = $script:textExtensions.Contains($extension) -or $Entry.Name -eq '.gitkeep'
  if (-not $isKnownText) {
    $probeLength = [int][Math]::Min([int64]4096, $Entry.Length)
    if ($probeLength -le 0) { return }
    $probeBytes = New-Object byte[] $probeLength
    $probeStream = $Entry.Open()
    try {
      $bytesRead = $probeStream.Read($probeBytes, 0, $probeBytes.Length)
    } finally {
      $probeStream.Dispose()
    }
    $probeText = [System.Text.Encoding]::UTF8.GetString($probeBytes, 0, $bytesRead)
    if (-not (Test-PublicHtmlPrefix -Content $probeText)) { return }
  }
  $stream = $Entry.Open()
  $reader = [System.IO.StreamReader]::new($stream, [System.Text.UTF8Encoding]::new($false, $false), $true)
  try {
    $content = $reader.ReadToEnd()
  } finally {
    $reader.Dispose()
  }
  $finding = Find-ForbiddenFormerEmployerClaim -Content $content
  if ($null -ne $finding) {
    Add-Failure "$DisplayPath contains an incorrect former-employer claim ($($finding.why)): $($finding.match)"
  }
}

function Test-Archive(
  [System.IO.Stream]$InputStream,
  [string]$DisplayPath,
  [int]$Depth,
  [string]$PolicyPathPrefix = '',
  [bool]$InsideApprovedDayOneBundle = $false
) {
  if ($Depth -gt 4) { Fail "Nested archive depth exceeded at $DisplayPath" }
  $archive = [System.IO.Compression.ZipArchive]::new($InputStream, [System.IO.Compression.ZipArchiveMode]::Read, $true)
  try {
    if ($Depth -eq 0 -and $DisplayPath -eq 'threats.pikov.expert') {
      $required = @('.htaccess', 'excluded-threats.csv', 'excluded.html', 'favicon.svg', 'index.html', 'robots.txt', 'sitemap.xml', 'software-threats.csv', 'thrlist.xlsx')
      $actual = @($archive.Entries | Where-Object { $_.Name } | ForEach-Object { $_.FullName.Replace('\', '/') })
      if ($actual.Count -ne $required.Count -or @(Compare-Object $required $actual -CaseSensitive).Count -gt 0) {
        Add-Failure "$DisplayPath does not contain exactly the reviewed nine public files"
      }
    }
    foreach ($entry in $archive.Entries) {
      if ([string]::IsNullOrWhiteSpace($entry.Name)) { continue }
      $entryPath = "$DisplayPath!$($entry.FullName.Replace('\','/'))"
      $normalizedEntryName = $entry.FullName.Replace('\','/')
      $policyEntryPath = if ([string]::IsNullOrWhiteSpace($PolicyPathPrefix)) {
        $normalizedEntryName
      } else {
        "$PolicyPathPrefix!/$normalizedEntryName"
      }
      $entryStartsApprovedDayOneBundle = $normalizedEntryName -match '(?i)(^|/)downloads/day-01-(?:canonical-safe-package|edited-transcript-and-summaries)\.zip$'
      $entryInsideApprovedDayOneBundle = $InsideApprovedDayOneBundle -or $entryStartsApprovedDayOneBundle
      if ($InsideApprovedDayOneBundle -and
          $normalizedEntryName -match '(?i)(^|/)(?:lab-results|participant-materials|program-and-environment)(?:/|$)') {
        Add-Failure "$entryPath is a quarantined Day 1 source path inside an approved public bundle"
      }
      foreach ($pattern in $script:forbiddenReleasePaths) {
        if ($policyEntryPath -match $pattern) {
          Add-Failure "$entryPath is a retired artifact that must not be published"
          break
        }
      }
      if (Test-ForbiddenBrandedFileName -EntryName $entry.FullName.Replace('\','/')) {
        Add-Failure "$entryPath uses forbidden branded file name"
      }

      $entryStream = $entry.Open()
      try {
        $hash = Get-Sha256Hex $entryStream
      } finally {
        $entryStream.Dispose()
      }
      if ($script:forbiddenHashes.Contains($hash)) {
        Add-Failure "$entryPath contains a forbidden branded visual asset ($hash)"
      }
      if ($entry.FullName -match '(?i)\.pdf$') {
        if (-not $script:reviewedPdfHashes.Contains($hash)) {
          Add-Failure "$entryPath is a public PDF without an approved reviewed SHA-256"
        }
      }

      if ($Depth -eq 0 -and $DisplayPath -eq 'threats.pikov.expert') {
        $threatsPublicFiles = @('.htaccess', 'excluded-threats.csv', 'excluded.html', 'favicon.svg', 'index.html', 'robots.txt', 'sitemap.xml', 'software-threats.csv', 'thrlist.xlsx')
        if ($normalizedEntryName -cnotin $threatsPublicFiles) {
          Add-Failure "$entryPath is outside the reviewed threat catalogue payload"
        }
        if ($normalizedEntryName -ceq 'thrlist.xlsx' -and $hash -cne 'e412ac6a8a6f49f0e21d532d87d86665c8df95354fa71c9fc0e7201f34f0fa2b') {
          Add-Failure "$entryPath differs from the reviewed public XLSX SHA-256"
        }
      }

      Test-TextEntry -Entry $entry -DisplayPath $entryPath

      if ($entry.FullName -match '(?i)\.(zip|docx|pptx|xlsx)$') {
        $nestedBuffer = [System.IO.MemoryStream]::new()
        $nestedStream = $entry.Open()
        try {
          $nestedStream.CopyTo($nestedBuffer)
          $nestedBuffer.Position = 0
          Test-Archive -InputStream $nestedBuffer -DisplayPath $entryPath -Depth ($Depth + 1) -PolicyPathPrefix $policyEntryPath -InsideApprovedDayOneBundle $entryInsideApprovedDayOneBundle
        } finally {
          $nestedStream.Dispose()
          $nestedBuffer.Dispose()
        }
      }
    }
  } finally {
    $archive.Dispose()
  }
}

if ($PolicySelfTest) {
  if (-not (Test-PublicHtmlPrefix -Content '<?xml version="1.0"?><html><head></head><body></body></html>')) {
    Fail 'Extensionless XHTML was not classified as public text'
  }
  $neutralExamples = @(
    (Decode-Utf8Base64 '0KPRh9C10LHQvdGL0Lkg0L/RgNC40LzQtdGAOiDQutC+0LzQv9Cw0L3QuNGPINCc0JDQodCa0J7QnCDQstGL0YHRgtGD0L/QsNC10YIg0LfQsNC60LDQt9GH0LjQutC+0Lwg0L/RgNC4INGA0LDQt9Cx0L7RgNC1INC80L7QtNC10LvQuCDRg9Cz0YDQvtC3Lg=='),
    (Decode-Utf8Base64 '0JDQstGC0L7RgCDQutGD0YDRgdCwIOKAlCDQktC40YLQsNC70LjQuSDQn9C40LrQvtCyLiDQo9GH0LXQsdC90YvQuSDQv9GA0LjQvNC10YA6INC60L7QvNC/0LDQvdC40Y8g0JzQkNCh0JrQntCcINCy0YvRgdGC0YPQv9Cw0LXRgiDQt9Cw0LrQsNC30YfQuNC60L7QvC4='),
    'Case study: MASCOM is used as a fictionalized customer in this exercise.'
  )
  foreach ($example in $neutralExamples) {
    if ($null -ne (Find-ForbiddenFormerEmployerClaim -Content $example)) {
      Fail "Neutral teaching example was rejected: $example"
    }
  }
  $forbiddenExamples = @(
    (Decode-Utf8Base64 '0JDQstGC0L7RgCDQu9C10LrRhtC40Lg6INCc0JDQodCa0J7QnC4='),
    (Decode-Utf8Base64 '0JLQuNGC0LDQu9C40Lkg0J/QuNC60L7QsiDigJQg0L/RgNC10L/QvtC00LDQstCw0YLQtdC70Ywg0KPQpiDQnNCQ0KHQmtCe0Jwu'),
    'This course was developed by MASCOM.',
    'Copyright © MASCOM. All rights reserved.',
    'MASCOM course materials.'
  )
  foreach ($example in $forbiddenExamples) {
    if ($null -eq (Find-ForbiddenFormerEmployerClaim -Content $example)) {
      Fail "Incorrect attribution claim was accepted: $example"
    }
  }
  if (Test-ForbiddenBrandedFileName -EntryName 'examples/mascom-case-study.html') {
    Fail 'Neutral example filename was rejected'
  }
  if (-not (Test-ForbiddenBrandedFileName -EntryName 'images/logo-mascom.svg')) {
    Fail 'Branded logo filename was accepted'
  }
  Write-Output 'PUBLIC AFFILIATION POLICY SELF-TEST OK'
  return
}

$rootPath = (Resolve-Path -LiteralPath $Root).Path
$projectPath = Join-Path $rootPath '_PROJECT'
if ([string]::IsNullOrWhiteSpace($ReleaseIndex)) {
  $ReleaseIndex = Get-LatestReleaseIndex $projectPath
}
if (-not (Test-Path -LiteralPath $ReleaseIndex -PathType Leaf)) { Fail "Release index does not exist: $ReleaseIndex" }

$targets = Get-Content -LiteralPath $ReleaseIndex -Encoding UTF8 -Raw | ConvertFrom-Json
foreach ($target in @($targets)) {
  $archivePath = [string]$target.archivePath
  if (-not (Test-Path -LiteralPath $archivePath -PathType Leaf)) {
    Fail "Release archive missing: $archivePath"
  }
  $stream = [System.IO.File]::OpenRead($archivePath)
  try {
    Test-Archive -InputStream $stream -DisplayPath ([string]$target.domain) -Depth 0
  } finally {
    $stream.Dispose()
  }
}

if ($failures.Count -gt 0) {
  throw "PUBLIC INDEPENDENCE TEST FAIL ($($failures.Count) shown):`n- $($failures -join "`n- ")"
}

Write-Output "PUBLIC INDEPENDENCE TEST OK archives=$(@($targets).Count)"
