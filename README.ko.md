# illustrations

[English](README.md) | **한국어**

코딩 에이전트에게 그림을 부탁하면 후보를 보여주고(칠할 수 있는 그림은 테마 색으로), 고른
그림을 SVG로 저장합니다. 기본으로 들어 있는 출처는 모두 상업용으로 써도 되는 공개
라이선스입니다.

```
> 빈 장바구니 화면에 넣을 그림 찾아줘

  (후보 6장을 --primary 색으로 칠한 미리보기가 열림)
  몇 번으로 할까요? public/illustrations/에 저장하려고 합니다.

> 2번

Saved public/illustrations/woman-shopping-cart.svg
Recolored to #e11d48 (73 places)
```

*"기능 카드에 로켓 그림 넣어줘"* 같은 작은 그림과 *"CTA 옆에 손그림 화살표 넣어줘"* 같은
손그림 표시도 됩니다.

> **`undraw`를 쓰고 계셨나요?** 같은 플러그인이고 1.0.0에서 이름을 바꿨습니다.
> [unDraw 라이선스가 허용하지 않아](#undraw는-어떻게-됐나요) 이제 unDraw에서 직접
> 검색하거나 내려받지 않습니다. `undraw`를 지우고 `illustrations`를 설치하세요.

## 설치

**Claude Code**

```bash
/plugin marketplace add CaesiumY/illustrations-plugin
```

이어서 `/plugin install illustrations@illustrations-plugin`을 실행합니다.

**Gemini CLI**

```bash
gemini extensions install https://github.com/CaesiumY/illustrations-plugin
```

**Codex, Cursor, Copilot, VS Code, Kiro**: 각 호스트의 플러그인 설치 기능에 이
저장소를 지정하세요. [Agent Plugins 1.0](https://agent-plugins.org) 매니페스트가
들어 있습니다.

**SKILL.md를 읽는 그 밖의 호스트**: 저장소를 클론하고 `skills/` 안의 폴더를
에이전트가 스킬을 찾는 위치에 심볼릭 링크로 연결하세요. 스킬이 `scripts/`의
스크립트를 쓰므로 복사하지 말고 링크해야 합니다.

Node 18 이상이 필요합니다. 의존성도 빌드 과정도 없습니다.

## 이렇게 부탁하세요

| 이렇게 말하면 | 동작하는 스킬 |
|---|---|
| "로그인 페이지에 쓸 일러스트 찾아줘" | `find-illustration` |
| "404 페이지에 넣을 그림 필요해" | `find-illustration` |
| "기능 카드마다 작은 그림 넣어줘" | `find-illustration` |
| "이 🚀를 그림으로 바꿔줘" | `find-illustration` |
| "이 SVG를 우리 브랜드 색으로 바꿔줘" | `find-illustration` |
| "CTA를 가리키는 손그림 화살표 넣어줘" | `hand-drawn-marks` |
| "추천 요금제에 동그라미 쳐줘" | `hand-drawn-marks` |

영어로 부탁해도 됩니다. 에이전트는 후보를 보여주고, 저장 위치와 색을 확인받은 뒤에
파일을 씁니다.

## 출처

| 출처 | 그림 | 느낌 | 라이선스 |
|---|---|---|---|
| [Flowbite Illustrations](https://flowbite.com/illustrations/) | 장면 53장, 그중 52장은 다크용도 있음 | 한 가지 색의 부드러운 그라데이션 | [MIT](https://github.com/themesberg/flowbite-illustrations/blob/main/LICENSE) |
| [Open Doodles](https://www.opendoodles.com/) (Pablo Stanley) | 장면 33장 | 검은 잉크에 강조색 하나 | [CC0](https://www.opendoodles.com/about) |
| [Highlights](https://www.highlights.design/) (outdraw.design) | 표시 117개 | 형광펜 붓 자국 | [CC0](https://www.highlights.design/) |
| [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (Microsoft) | 사물 하나를 그린 작은 그림 1,595개 | 납작한 모양, 입체 느낌, 단색 중 선택 | [MIT](https://github.com/microsoft/fluentui-emoji/blob/main/LICENSE) |

Fluent Emoji는 원래 색을 그대로 쓰고, 단색 스타일만 테마 색으로 칠합니다. 피부색 버전은
없어서 사람과 손은 기본 노란색으로 나옵니다.

플러그인에는 그림이 아니라 이름, 검색어, 주소만 들어 있습니다. 그림은 고른 순간에
받아오고, 여기 기록된 해시와 다르면 저장하지 않습니다.

## 라이선스

이 저장소의 코드는 MIT입니다. Fluent Emoji의 검색어는 Microsoft와 Unicode의 자료이며
[저작권 문구](THIRD_PARTY_NOTICES.md)를 함께 두었습니다. 그림은 각자의 라이선스를 따르며, 저장한 SVG 맨 위의
주석에 적혀 있습니다.

- **Flowbite**는 MIT라서 저작권 문구를 함께 두어야 합니다. 그 주석이 저작권
  문구이니 지우지 마세요. 템플릿, 테마, UI 키트를 판매하거나 배포한다면 Flowbite
  사이트는 일러스트 페이지로 가는 눈에 보이는 링크도 요구합니다.
- **Fluent Emoji**도 MIT라서 주석을 지우지 마세요.
- **Open Doodles와 Highlights**는 CC0라서 지켜야 할 조건이 없습니다.

2026년 12월에 라이선스를 읽고 이해한 내용이며 법률 자문이 아닙니다.

### unDraw는 어떻게 됐나요

[unDraw 라이선스](https://undraw.co/license)는 그림을 프로젝트에 쓰는 것을
허용합니다. 상업용도 되고 출처를 적지 않아도 됩니다. 허용하지 않는 것은 이 플러그인의
이전 버전 같은 도구입니다. 제한 범위를 원문은 이렇게 적고 있습니다.

> "extends to automated and non-automated ways to link, embed, scrape, search or
> download the assets"

동의 없이 그림을 링크, 삽입, 수집, 검색, 다운로드하는 자동 및 수동 방식에 모두
적용된다는 뜻입니다. Handcrafts의 조건도 비슷합니다.

그래도 unDraw에는 위 출처보다 훨씬 다양한 주제가 있습니다. 여기에 맞는 그림이 없으면
에이전트가 unDraw 검색 페이지 링크를 드립니다. 사이트에서 직접 골라 내려받으시면, 색을
맞추고 코드에 넣는 일은 에이전트가 합니다. 자세한 이유는
[ADR 0001](docs/adr/0001-only-sources-that-permit-automation.md)에 있습니다.

## CLI 직접 쓰기

```bash
node scripts/illustrations.mjs search "장바구니" --kind scene
node scripts/illustrations.mjs preview flowbite/woman-shopping-cart open-doodles/unboxing --color "#e11d48"
node scripts/illustrations.mjs get flowbite/woman-shopping-cart --out public/illustrations --color "#e11d48"
node scripts/illustrations.mjs get fluent/rocket --out public/illustrations --style mono --color "#e11d48"
node scripts/illustrations.mjs recolor hero.svg --color "#e11d48" --from "#6c63ff"
```

`--color`에는 스타일시트에 적힌 값을 그대로 넣습니다. `#3b82f6`, shadcn/ui의
`214 92% 58%`, `hsl()`, `rgb()`, `oklch()`, `oklab()`을 받습니다. SVG에는 투명도를 뺀
hex로 적습니다.

`--style`은 작은 그림의 모양을 고릅니다. `flat`(기본, 납작), `color`(입체), `mono`(단색)가
있고 `mono`만 `--color`를 받습니다.

`--color` 없이 저장한 손그림 표시와 `mono` 그림은 `currentColor`를 씁니다. 코드에 직접 넣으면 글자
색을 따라가고, `<img>`나 CSS 배경에서는 검게 보입니다.

종료 코드: `0` 성공, `1` 사용법 오류, `2` 네트워크 오류, `3` 맞는 그림이 없거나 파일이
예상과 다름, `4` 파일을 쓰지 못함.

## 개발

```bash
node scripts/illustrations.test.mjs
node scripts/illustrations.test.mjs --online
```

두 번째 명령은 목록의 모든 파일을 받아 해시와 색까지 확인합니다. GitHub에서 첫 번째는 PR마다,
두 번째는 매주 돌립니다. 우리가 관리하지 않는 서버에 있는 그림도 있기 때문입니다. 그림을 추가하려면
`scripts/catalog.json`에 항목을 넣으세요. `hash`는 파일 SHA-256의 앞 32자리입니다. Fluent Emoji 항목은
`scripts/build-fluent.mjs`가 만드니 그 스크립트를 고치세요. 새
출처는 [ADR 0001](docs/adr/0001-only-sources-that-permit-automation.md)의 기준을
만족해야 합니다.
