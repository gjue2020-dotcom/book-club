# 책책책책을 읽읍시다

매주 각자의 고민과 책에서 찾은 실마리를 나누는 독서모임 웹앱입니다.

## 무료 플랜으로 시작하기

1. [Neon](https://console.neon.tech/)의 Free 플랜에서 프로젝트를 하나 만들고 Connect에서 PostgreSQL 연결 문자열을 복사합니다.
2. [Render](https://dashboard.render.com/)에서 New → Blueprint를 열고 GitHub의 book-club 저장소를 선택합니다. render.yaml에 지정한 Web Service 하나가 Free인지 확인합니다. 별도 디스크나 Render Postgres는 필요 없습니다.
3. DATABASE_URL에 Neon 연결 문자열을, SETUP_KEY에 모임장만 아는 긴 임의의 등록 키를 넣습니다. 두 값은 Render의 비밀 환경 변수에만 입력하세요.
4. 배포된 HTTPS 주소에서 등록 키로 모임장 계정을 만듭니다. 멤버에게는 사이트 주소와 모임원 초대 코드만 전달합니다.

## 운영

한 모임에 전용 데이터베이스 하나를 사용합니다. 앱이 첫 실행 시 club 테이블을 만듭니다. 기존 PC의 기록은 자동 이전되지 않습니다. 무료 한도와 절전 정책은 [Neon](https://neon.com/pricing)과 [Render](https://render.com/docs/free)에서 확인하세요. 데이터를 보관하려면 정기적으로 별도 백업하세요.

## 개발

Node.js 24에서 npm install 후 테스트 전용 PostgreSQL의 DATABASE_URL과 SETUP_KEY를 환경 변수로 설정하고 npm start를 실행합니다. 기본 주소는 http://127.0.0.1:4387 입니다. TLS 인증서 검증을 사용합니다.
