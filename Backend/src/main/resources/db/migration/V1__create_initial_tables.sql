CREATE TABLE `parents` (
    `id` INT NOT NULL AUTO_INCREMENT
        COMMENT '부모 계정 식별자',

    `name` VARCHAR(100) NOT NULL
        COMMENT '부모 계정 이름',

    `account_status` BOOLEAN NOT NULL DEFAULT TRUE
        COMMENT 'TRUE: 활성, FALSE: 비활성',

    PRIMARY KEY (`id`)
)
COMMENT = 'OAuth로 가입한 부모 회원 계정. 하나의 계정에서 여러 아이 프로필을 관리한다.';


CREATE TABLE `social_accounts` (
    `id` INT NOT NULL AUTO_INCREMENT
        COMMENT '소셜 계정 연결 식별자',

    `parent_id` INT NOT NULL
        COMMENT '연결된 부모 계정 ID',

    `provider` ENUM('KAKAO', 'NAVER', 'GOOGLE') NOT NULL
        COMMENT 'OAuth 제공자',

    `provider_user_id` VARCHAR(255) NOT NULL
        COMMENT 'OAuth 제공자가 발급한 서비스별 사용자 식별자',

    PRIMARY KEY (`id`),

    UNIQUE KEY `UK_social_accounts_provider_user`
        (`provider`, `provider_user_id`),

    UNIQUE KEY `UK_social_accounts_parent_provider`
        (`parent_id`, `provider`),

    KEY `IX_social_accounts_parent_id` (`parent_id`),

    CONSTRAINT `FK_parents_TO_social_accounts`
        FOREIGN KEY (`parent_id`)
        REFERENCES `parents` (`id`)
        ON DELETE CASCADE
)
COMMENT = '부모 계정과 카카오·네이버·구글 OAuth 계정의 연결 정보. provider와 provider_user_id 조합으로 로그인 사용자를 식별한다.';


CREATE TABLE `refresh_tokens` (
    `id` INT NOT NULL AUTO_INCREMENT
        COMMENT 'Refresh Token 레코드 식별자',

    `parent_id` INT NOT NULL
        COMMENT '토큰을 발급받은 부모 계정 ID',

    `token_hash` VARCHAR(255) NOT NULL
        COMMENT 'Refresh Token 해시값. 원문 저장 금지',

    `expires_at` TIMESTAMP NOT NULL
        COMMENT 'Refresh Token 만료 시각. UTC 기준',

    PRIMARY KEY (`id`),

    UNIQUE KEY `UK_refresh_tokens_token_hash` (`token_hash`),

    KEY `IX_refresh_tokens_parent_id` (`parent_id`),

    CONSTRAINT `FK_parents_TO_refresh_tokens`
        FOREIGN KEY (`parent_id`)
        REFERENCES `parents` (`id`)
        ON DELETE CASCADE
)
COMMENT = 'Access Token 재발급용 Refresh Token. 로그인 기기마다 한 건을 저장할 수 있다.';


CREATE TABLE `children` (
    `id` INT NOT NULL AUTO_INCREMENT
        COMMENT '아이 프로필 식별자',

    `parent_id` INT NOT NULL
        COMMENT '아이 프로필을 소유한 부모 계정 ID',

    `name` VARCHAR(100) NOT NULL
        COMMENT '아이 이름',

    `birth_date` DATE NOT NULL
        COMMENT '아이 생년월일. 나이는 저장하지 않고 계산',

    `gender` ENUM('MALE', 'FEMALE') NULL
        COMMENT 'MALE: 남성, FEMALE: 여성',

    `profile_image_key` VARCHAR(500) NULL
        COMMENT 'S3 프로필 이미지 Object Key. 전체 URL이 아님',

    PRIMARY KEY (`id`),

    KEY `IX_children_parent_id` (`parent_id`),

    CONSTRAINT `FK_parents_TO_children`
        FOREIGN KEY (`parent_id`)
        REFERENCES `parents` (`id`)
        ON DELETE CASCADE
)
COMMENT = '부모 계정에 종속된 아이 프로필. 부모 한 명은 여러 아이를 관리할 수 있다.';


CREATE TABLE `interests` (
    `id` INT NOT NULL AUTO_INCREMENT
        COMMENT '관심사 식별자',

    `interest_name` VARCHAR(100) NOT NULL
        COMMENT '관심사 이름',

    `category` VARCHAR(100) NULL
        COMMENT '관심사의 상위 분류. 예: 동물, 탈것, 캐릭터',

    `is_default` BOOLEAN NOT NULL DEFAULT FALSE
        COMMENT 'TRUE: 서비스 기본 제공, FALSE: 사용자 또는 AI 추가',

    `is_active` BOOLEAN NOT NULL DEFAULT TRUE
        COMMENT 'TRUE: 사용 가능, FALSE: 신규 연결 중단',

    PRIMARY KEY (`id`),

    UNIQUE KEY `UK_interests_interest_name` (`interest_name`)
)
COMMENT = '서비스에서 사용하는 관심사 마스터 데이터.';


CREATE TABLE `child_interests` (
    `child_id` INT NOT NULL
        COMMENT '관심사를 가진 아이 ID',

    `interest_id` INT NOT NULL
        COMMENT '아이에게 연결된 관심사 ID',

    `source` ENUM('DEFAULT', 'USER', 'AI')
        NOT NULL DEFAULT 'USER'
        COMMENT 'DEFAULT: 기본 제공, USER: 부모 등록, AI: 발화 분석으로 발견',

    `status` ENUM('PENDING', 'ACTIVE', 'REJECTED')
        NOT NULL DEFAULT 'ACTIVE'
        COMMENT 'PENDING: 확인 전, ACTIVE: 사용 중, REJECTED: 관심 없음',

    PRIMARY KEY (`child_id`, `interest_id`),

    KEY `IX_child_interests_interest_id` (`interest_id`),

    CONSTRAINT `FK_children_TO_child_interests`
        FOREIGN KEY (`child_id`)
        REFERENCES `children` (`id`)
        ON DELETE CASCADE,

    CONSTRAINT `FK_interests_TO_child_interests`
        FOREIGN KEY (`interest_id`)
        REFERENCES `interests` (`id`)
        ON DELETE RESTRICT
)
COMMENT = '아이와 관심사의 N:M 연결. 같은 아이에게 같은 관심사는 중복 연결할 수 없다.';


CREATE TABLE `call_rooms` (
    `id` INT NOT NULL AUTO_INCREMENT
        COMMENT '서비스 내부 통화 식별자',

    `child_id` INT NOT NULL
        COMMENT '통화 대상 아이 ID',

    `room_status` ENUM(
        'WAITING',
        'ACTIVE',
        'ENDED',
        'CANCELLED',
        'FAILED'
    ) NOT NULL DEFAULT 'WAITING'
        COMMENT 'WAITING: 대기, ACTIVE: 통화 중, ENDED: 정상 종료, CANCELLED: 취소 또는 대기 만료, FAILED: 비정상 종료',

    `started_at` TIMESTAMP NULL DEFAULT NULL
        COMMENT '실제 통화 시작 시각. UTC 기준',

    `ended_at` TIMESTAMP NULL DEFAULT NULL
        COMMENT '실제 통화 종료 시각. UTC 기준',

    PRIMARY KEY (`id`),

    KEY `IX_call_rooms_child_status`
        (`child_id`, `room_status`),

    CONSTRAINT `FK_children_TO_call_rooms`
        FOREIGN KEY (`child_id`)
        REFERENCES `children` (`id`)
        ON DELETE CASCADE
)
COMMENT = '영상통화 한 건의 영구 기록. LiveKit 방 이름은 call-room-{id} 규칙으로 생성한다.';


CREATE TABLE `diaries` (
    `id` INT NOT NULL AUTO_INCREMENT
        COMMENT '그림일기 식별자',

    `call_room_id` INT NOT NULL
        COMMENT '그림일기가 생성된 통화 ID. 통화당 일기 한 건',

    `title` VARCHAR(100) NULL
        COMMENT 'AI가 생성한 그림일기 제목. 생성 전 또는 실패 시 NULL 가능',

    `body` TEXT NULL
        COMMENT 'AI가 생성한 그림일기 본문. 생성 전 또는 실패 시 NULL 가능',

    `diary_date` DATE NOT NULL
        COMMENT '그림일기 날짜. 일반적으로 통화가 진행된 날짜',

    `diary_status` ENUM(
        'PENDING',
        'PROCESSING',
        'COMPLETED',
        'FAILED',
        'CONFIRMED'
    ) NOT NULL DEFAULT 'PENDING'
        COMMENT 'PENDING: 대기, PROCESSING: 생성 중, COMPLETED: 완료, FAILED: 실패, CONFIRMED: 부모 확인',

    `drawing_object_key` VARCHAR(500) NULL
        COMMENT 'S3에 저장된 최종 그림의 Object Key. 전체 URL이 아님',

    `memo_content` TEXT NULL
        COMMENT '부모가 작성한 선택 메모',

    PRIMARY KEY (`id`),

    UNIQUE KEY `UK_diaries_call_room_id` (`call_room_id`),

    CONSTRAINT `FK_call_rooms_TO_diaries`
        FOREIGN KEY (`call_room_id`)
        REFERENCES `call_rooms` (`id`)
        ON DELETE CASCADE
)
COMMENT = '통화 종료 후 AI가 생성한 그림일기. 통화 한 건당 최대 한 건만 생성한다.';
