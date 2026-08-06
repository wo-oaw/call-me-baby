def sendMattermostNotify(String result, Map info = [:]) {
    def target = info.target ?: 'backend'
    def titleLine = result == 'SUCCESS'
            ? "## Jenkins ${target} deployment success"
            : result == 'NOT_BUILT'
                    ? "## Jenkins ${target} deployment skipped"
                    : "## Jenkins ${target} deployment failed"

    def lines = []
    if (info.branch) {
        lines << "**Branch**: ${info.branch}"
    }
    if (info.commit) {
        lines << "**Commit**: ${info.commit}"
    }
    if (info.buildUrl) {
        lines << "**Build**: [Details](${info.buildUrl})"
    }
    if (info.details) {
        lines << "**Details**: ${info.details}"
    }

    def text = titleLine + (lines ? "\n\n" + lines.join("\n") : "")

    writeFile file: 'mattermost-payload.json', text: groovy.json.JsonOutput.toJson([
            text    : text,
            username: 'Jenkins'
    ])

    withCredentials([string(credentialsId: 'mattermost-webhook', variable: 'MM_WEBHOOK')]) {
        sh '''
            curl -sS -f -X POST -H 'Content-Type: application/json' \
              --data-binary @mattermost-payload.json \
              "$MM_WEBHOOK" || true
        '''
    }
}

def resolveBranchValue(Object rawValue, String branchDefault, List knownEnvironmentValues = []) {
    def value = rawValue == null ? '' : rawValue.toString().trim()
    if (!value || value == 'auto' || knownEnvironmentValues.contains(value)) {
        return branchDefault
    }
    return value
}

pipeline {
    agent any

    parameters {
        choice(name: 'DEPLOY_TARGET', choices: ['auto', 'backend', 'frontend', 'stt', 'all'], description: 'Deployment target. auto deploys only changed areas.')
        string(name: 'DOCKER_IMAGE', defaultValue: 'wooaw/callmebaby-backend', description: 'Docker Hub image name without tag')
        string(name: 'INTEREST_AI_IMAGE', defaultValue: 'wooaw/callmebaby-interest-ai', description: 'Docker Hub interest AI image name without tag')
        string(name: 'DIARY_AI_IMAGE', defaultValue: 'wooaw/callmebaby-diary-ai', description: 'Docker Hub diary AI image name without tag')
        string(name: 'IMAGE_ALIAS_TAG', defaultValue: 'auto', description: 'Stable image tag. auto resolves develop to dev and main to prod.')
        string(name: 'STT_API_IMAGE', defaultValue: 'wooaw/callmebaby-stt-api', description: 'Docker Hub STT API image name without tag')
        string(name: 'STT_AGENT_MANAGER_IMAGE', defaultValue: 'wooaw/callmebaby-stt-agent-manager', description: 'Docker Hub STT Agent Manager image name without tag')
        string(name: 'EC2_HOST', defaultValue: 'i15B101.p.ssafy.io', description: 'EC2 host or domain')
        string(name: 'DEPLOY_DIR', defaultValue: 'auto', description: 'Deployment directory on EC2. auto resolves by branch.')
        string(name: 'COMPOSE_FILE', defaultValue: 'auto', description: 'Compose file to copy to the EC2 deployment directory. auto resolves by branch.')
        string(name: 'HEALTH_URL', defaultValue: 'auto', description: 'Health check URL from EC2. auto resolves by branch.')
        string(name: 'CONTAINER_NAME_PREFIX', defaultValue: 'auto', description: 'Container name prefix used for deployment diagnostics. auto resolves by branch.')
        string(name: 'GCP_STT_HOST', defaultValue: '34.16.240.194', description: 'GCP STT GPU server host or IP')
        string(name: 'GCP_STT_DEPLOY_DIR', defaultValue: '/opt/callmebaby/repo', description: 'Repository directory on GCP STT server')
        string(name: 'GCP_STT_ENV_FILE', defaultValue: 'auto', description: 'STT env file path on GCP STT server. auto resolves by branch.')
        string(name: 'GCP_STT_COMPOSE_FILE', defaultValue: 'AI/stt/compose.gpu.yml', description: 'STT compose file path from GCP deploy dir')
        string(name: 'GCP_STT_MANAGER_HEALTH_URL', defaultValue: 'auto', description: 'STT agent manager health URL on GCP. auto resolves by branch.')
        string(name: 'VERCEL_ORG_ID', defaultValue: 'team_lfiAss8SFPneV5h7n2AsXBWs', description: 'Vercel team/org ID')
        string(name: 'VERCEL_PROJECT_ID', defaultValue: 'auto', description: 'Vercel frontend project ID. auto resolves by branch.')
    }

    environment {
        DOCKERHUB_CREDENTIALS_ID = 'dockerhub-credentials'
        EC2_SSH_CREDENTIALS_ID = 'ec2-ssh-key'
        GCP_STT_SSH_CREDENTIALS_ID = 'gcp-stt-ssh-key'
        VERCEL_CREDENTIALS_ID = 'vercel-token'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Resolve Deployment Config') {
            steps {
                script {
                    def branch = (env.GIT_BRANCH ?: env.BRANCH_NAME ?: '').trim()
                    def isProdBranch = branch == 'main' || branch == 'origin/main' || branch.endsWith('/main')

                    env.DEPLOY_ENV = isProdBranch ? 'prod' : 'dev'
                    env.EFFECTIVE_IMAGE_ALIAS_TAG = resolveBranchValue(
                            params.IMAGE_ALIAS_TAG,
                            env.DEPLOY_ENV,
                            ['dev', 'prod']
                    )
                    env.EFFECTIVE_DEPLOY_DIR = resolveBranchValue(
                            params.DEPLOY_DIR,
                            isProdBranch ? '/opt/callmebaby/prod' : '/opt/callmebaby/backend',
                            ['/opt/callmebaby/backend', '/opt/callmebaby/prod']
                    )
                    env.EFFECTIVE_COMPOSE_FILE = resolveBranchValue(
                            params.COMPOSE_FILE,
                            isProdBranch ? 'infra/prod/compose.yml' : 'infra/backend/compose.yml',
                            ['infra/backend/compose.yml', 'infra/prod/compose.yml']
                    )
                    env.EFFECTIVE_HEALTH_URL = resolveBranchValue(
                            params.HEALTH_URL,
                            isProdBranch ? 'http://localhost:8081/actuator/health' : 'http://localhost:8080/actuator/health',
                            ['http://localhost:8080/actuator/health', 'http://localhost:8081/actuator/health']
                    )
                    env.EFFECTIVE_CONTAINER_NAME_PREFIX = resolveBranchValue(
                            params.CONTAINER_NAME_PREFIX,
                            isProdBranch ? 'callmebaby-prod' : 'callmebaby',
                            ['callmebaby', 'callmebaby-prod']
                    )
                    env.EFFECTIVE_GCP_STT_ENV_FILE = resolveBranchValue(
                            params.GCP_STT_ENV_FILE,
                            isProdBranch ? '/opt/callmebaby/stt-prod/.env' : '/opt/callmebaby/stt/.env',
                            ['/opt/callmebaby/stt/.env', '/opt/callmebaby/stt-prod/.env']
                    )
                    env.EFFECTIVE_GCP_STT_MANAGER_HEALTH_URL = resolveBranchValue(
                            params.GCP_STT_MANAGER_HEALTH_URL,
                            isProdBranch ? 'http://localhost:8011/health/ready' : 'http://localhost:8010/health/ready',
                            ['http://localhost:8010/health/ready', 'http://localhost:8011/health/ready']
                    )
                    env.EFFECTIVE_VERCEL_PROJECT_ID = resolveBranchValue(
                            params.VERCEL_PROJECT_ID,
                            isProdBranch ? 'prj_1IiwaxEvdEjLxNZuzAmHsEKjH1Or' : 'prj_upfYIR7zUVLXQuVJ6STt76wsSNXT',
                            ['prj_1IiwaxEvdEjLxNZuzAmHsEKjH1Or', 'prj_upfYIR7zUVLXQuVJ6STt76wsSNXT']
                    )

echo """
Resolved deployment config:
  branch=${branch}
  deployEnv=${env.DEPLOY_ENV}
  imageAliasTag=${env.EFFECTIVE_IMAGE_ALIAS_TAG}
  deployDir=${env.EFFECTIVE_DEPLOY_DIR}
  composeFile=${env.EFFECTIVE_COMPOSE_FILE}
  healthUrl=${env.EFFECTIVE_HEALTH_URL}
  containerNamePrefix=${env.EFFECTIVE_CONTAINER_NAME_PREFIX}
  gcpSttEnvFile=${env.EFFECTIVE_GCP_STT_ENV_FILE}
  gcpSttManagerHealthUrl=${env.EFFECTIVE_GCP_STT_MANAGER_HEALTH_URL}
  vercelProjectId=${env.EFFECTIVE_VERCEL_PROJECT_ID}
""".stripIndent().trim()
                }
            }
        }

        stage('Check Changes') {
            steps {
                script {
                    env.BACKEND_CHANGED = 'false'
                    env.FRONTEND_CHANGED = 'false'
                    env.STT_CHANGED = 'false'
                    env.FRONTEND_DEPLOYMENT_URL = ''

                    def changedFiles = sh(
                            script: '''
                                parents="$(git rev-list --parents -n 1 "$GIT_COMMIT")"
                                set -- $parents

                                if [ "$#" -gt 2 ]; then
                                    git diff --name-only "$GIT_COMMIT^1" "$GIT_COMMIT"
                                elif [ -n "$GIT_PREVIOUS_COMMIT" ] && git cat-file -e "$GIT_PREVIOUS_COMMIT^{commit}" 2>/dev/null; then
                                    git diff --name-only "$GIT_PREVIOUS_COMMIT" "$GIT_COMMIT"
                                elif [ -n "$GIT_PREVIOUS_SUCCESSFUL_COMMIT" ] && git cat-file -e "$GIT_PREVIOUS_SUCCESSFUL_COMMIT^{commit}" 2>/dev/null; then
                                    git diff --name-only "$GIT_PREVIOUS_SUCCESSFUL_COMMIT" "$GIT_COMMIT"
                                else
                                    git diff-tree --no-commit-id --name-only -r -m "$GIT_COMMIT"
                                fi
                            ''',
                            returnStdout: true
                    ).trim()

                    if (!changedFiles) {
                        echo 'No change list was available. Continuing backend, frontend, and STT deployment.'
                        env.BACKEND_CHANGED = 'true'
                        env.FRONTEND_CHANGED = 'true'
                        env.STT_CHANGED = 'true'
                        return
                    }

                    def changedFileLines = changedFiles.readLines()
                    def pipelineChanged = changedFiles.readLines().any { file ->
                        file == 'Jenkinsfile'
                    }

                    def backendChanged = changedFileLines.any { file ->
                        file.startsWith('AI/interest/') ||
                                file.startsWith('AI/diary/') ||
                                file.startsWith('Backend/') ||
                                file.startsWith('infra/')
                    }

                    def frontendChanged = changedFileLines.any { file ->
                        file.startsWith('Frontend/')
                    }

                    def sttChanged = changedFileLines.any { file ->
                        file.startsWith('AI/stt/')
                    }

                    def deployTarget = params.DEPLOY_TARGET ?: 'auto'
                    if (deployTarget == 'backend') {
                        backendChanged = true
                        frontendChanged = false
                        sttChanged = false
                    } else if (deployTarget == 'frontend') {
                        backendChanged = false
                        frontendChanged = true
                        sttChanged = false
                    } else if (deployTarget == 'stt') {
                        backendChanged = false
                        frontendChanged = false
                        sttChanged = true
                    } else if (deployTarget == 'all') {
                        backendChanged = true
                        frontendChanged = true
                        sttChanged = true
                    } else if (pipelineChanged && !backendChanged && !frontendChanged && !sttChanged) {
                        echo 'Only Jenkinsfile changed and DEPLOY_TARGET=auto. Skipping deployment.'
                    }

                    env.BACKEND_CHANGED = backendChanged ? 'true' : 'false'
                    env.FRONTEND_CHANGED = frontendChanged ? 'true' : 'false'
                    env.STT_CHANGED = sttChanged ? 'true' : 'false'

                    if (backendChanged) {
                        echo "Backend-related changes detected:\n${changedFiles}"
                    } else {
                        echo "No backend-related changes detected. Skipping backend deployment.\n${changedFiles}"
                    }

                    if (frontendChanged) {
                        echo "Frontend-related changes detected:\n${changedFiles}"
                    } else {
                        echo "No frontend-related changes detected. Skipping frontend deployment.\n${changedFiles}"
                    }

                    if (sttChanged) {
                        echo "STT-related changes detected:\n${changedFiles}"
                    } else {
                        echo "No STT-related changes detected. Skipping STT deployment.\n${changedFiles}"
                    }

                    if (!backendChanged && !frontendChanged && !sttChanged) {
                        currentBuild.result = 'NOT_BUILT'
                    }
                }
            }
        }

        stage('Preflight') {
            when {
                expression { env.BACKEND_CHANGED == 'true' }
            }
            steps {
                sh '''
                    java -version
                    git --version
                    docker version
                '''
            }
        }

        stage('Gradle Test and Build') {
            when {
                expression { env.BACKEND_CHANGED == 'true' }
            }
            steps {
                dir('Backend') {
                    retry(2) {
                        sh '''
                            chmod +x gradlew
                            ./gradlew clean test bootJar --no-daemon --max-workers=1
                        '''
                    }
                }
            }
        }

        stage('Docker Build') {
            when {
                expression { env.BACKEND_CHANGED == 'true' }
            }
            steps {
                script {
                    def aliasTag = (env.EFFECTIVE_IMAGE_ALIAS_TAG ?: 'dev').trim()
                    env.IMAGE_TAG = "${params.DOCKER_IMAGE}:${env.BUILD_NUMBER}"
                    env.BACKEND_ALIAS_IMAGE = "${params.DOCKER_IMAGE}:${aliasTag}"
                    env.INTEREST_AI_IMAGE_TAG = "${params.INTEREST_AI_IMAGE}:${env.BUILD_NUMBER}"
                    env.INTEREST_AI_ALIAS_IMAGE = "${params.INTEREST_AI_IMAGE}:${aliasTag}"
                    env.DIARY_AI_IMAGE_TAG = "${params.DIARY_AI_IMAGE}:${env.BUILD_NUMBER}"
                    env.DIARY_AI_ALIAS_IMAGE = "${params.DIARY_AI_IMAGE}:${aliasTag}"
                }
                sh '''
                    docker build -t "$IMAGE_TAG" -t "$BACKEND_ALIAS_IMAGE" Backend
                    docker build -f AI/interest/Dockerfile -t "$INTEREST_AI_IMAGE_TAG" -t "$INTEREST_AI_ALIAS_IMAGE" .
                    docker build -f AI/diary/Dockerfile -t "$DIARY_AI_IMAGE_TAG" -t "$DIARY_AI_ALIAS_IMAGE" .
                '''
            }
        }

        stage('Docker Push') {
            when {
                expression { env.BACKEND_CHANGED == 'true' }
            }
            steps {
                withCredentials([usernamePassword(credentialsId: env.DOCKERHUB_CREDENTIALS_ID, usernameVariable: 'DOCKERHUB_USERNAME', passwordVariable: 'DOCKERHUB_TOKEN')]) {
                    sh '''
                        echo "$DOCKERHUB_TOKEN" | docker login -u "$DOCKERHUB_USERNAME" --password-stdin
                        docker push "$IMAGE_TAG"
                        docker push "$BACKEND_ALIAS_IMAGE"
                        docker push "$INTEREST_AI_IMAGE_TAG"
                        docker push "$INTEREST_AI_ALIAS_IMAGE"
                        docker push "$DIARY_AI_IMAGE_TAG"
                        docker push "$DIARY_AI_ALIAS_IMAGE"
                    '''
                }
            }
        }

        stage('STT Docker Build') {
            when {
                expression { env.STT_CHANGED == 'true' }
            }
            steps {
                script {
                    def aliasTag = (env.EFFECTIVE_IMAGE_ALIAS_TAG ?: 'dev').trim()
                    env.STT_API_IMAGE_TAG = "${params.STT_API_IMAGE}:${env.BUILD_NUMBER}"
                    env.STT_API_ALIAS_IMAGE = "${params.STT_API_IMAGE}:${aliasTag}"
                    env.STT_AGENT_MANAGER_IMAGE_TAG = "${params.STT_AGENT_MANAGER_IMAGE}:${env.BUILD_NUMBER}"
                    env.STT_AGENT_MANAGER_ALIAS_IMAGE = "${params.STT_AGENT_MANAGER_IMAGE}:${aliasTag}"
                }
                sh '''
                    docker build -f AI/stt/Dockerfile.gpu -t "$STT_API_IMAGE_TAG" -t "$STT_API_ALIAS_IMAGE" .
                    docker build -f AI/stt/Dockerfile.agent -t "$STT_AGENT_MANAGER_IMAGE_TAG" -t "$STT_AGENT_MANAGER_ALIAS_IMAGE" .
                '''
            }
        }

        stage('STT Docker Push') {
            when {
                expression { env.STT_CHANGED == 'true' }
            }
            steps {
                withCredentials([usernamePassword(credentialsId: env.DOCKERHUB_CREDENTIALS_ID, usernameVariable: 'DOCKERHUB_USERNAME', passwordVariable: 'DOCKERHUB_TOKEN')]) {
                    sh '''
                        echo "$DOCKERHUB_TOKEN" | docker login -u "$DOCKERHUB_USERNAME" --password-stdin
                        docker push "$STT_API_IMAGE_TAG"
                        docker push "$STT_API_ALIAS_IMAGE"
                        docker push "$STT_AGENT_MANAGER_IMAGE_TAG"
                        docker push "$STT_AGENT_MANAGER_ALIAS_IMAGE"
                    '''
                }
            }
        }

        stage('Deploy STT to GCP') {
            when {
                expression { env.STT_CHANGED == 'true' }
            }
            steps {
                withCredentials([sshUserPrivateKey(credentialsId: env.GCP_STT_SSH_CREDENTIALS_ID, keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER')]) {
                    sh '''
                        scp -i "$SSH_KEY" -o StrictHostKeyChecking=no AI/stt/compose.gpu.yml "$SSH_USER@$GCP_STT_HOST:$GCP_STT_DEPLOY_DIR/AI/stt/compose.gpu.yml"
                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$GCP_STT_HOST" "cd '$GCP_STT_DEPLOY_DIR' && STT_API_IMAGE='$STT_API_ALIAS_IMAGE' STT_AGENT_MANAGER_IMAGE='$STT_AGENT_MANAGER_ALIAS_IMAGE' docker compose -p 'callmebaby-stt-$DEPLOY_ENV' --env-file '$EFFECTIVE_GCP_STT_ENV_FILE' -f '$GCP_STT_COMPOSE_FILE' pull stt-api stt-agent-manager && STT_API_IMAGE='$STT_API_ALIAS_IMAGE' STT_AGENT_MANAGER_IMAGE='$STT_AGENT_MANAGER_ALIAS_IMAGE' docker compose -p 'callmebaby-stt-$DEPLOY_ENV' --env-file '$EFFECTIVE_GCP_STT_ENV_FILE' -f '$GCP_STT_COMPOSE_FILE' up -d stt-api stt-agent-manager"
                    '''
                }
            }
        }

        stage('STT Health Check') {
            when {
                expression { env.STT_CHANGED == 'true' }
            }
            steps {
                withCredentials([sshUserPrivateKey(credentialsId: env.GCP_STT_SSH_CREDENTIALS_ID, keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER')]) {
                    script {
                        timeout(time: 5, unit: 'MINUTES') {
                            waitUntil {
                                def status = sh(
                                    script: '''
                                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$GCP_STT_HOST" "curl -fsS '$EFFECTIVE_GCP_STT_MANAGER_HEALTH_URL' >/dev/null"
                                    ''',
                                    returnStatus: true
                                )

                                if (status == 0) {
                                    echo 'STT health check passed'
                                    return true
                                }

                                echo 'STT health check failed. retrying...'
                                sleep 10
                                return false
                            }
                        }
                    }
                }
            }
            post {
                failure {
                    withCredentials([sshUserPrivateKey(credentialsId: env.GCP_STT_SSH_CREDENTIALS_ID, keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER')]) {
                        sh '''
                            ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$GCP_STT_HOST" "cd '$GCP_STT_DEPLOY_DIR' && docker compose -p 'callmebaby-stt-$DEPLOY_ENV' --env-file '$EFFECTIVE_GCP_STT_ENV_FILE' -f '$GCP_STT_COMPOSE_FILE' ps && docker compose -p 'callmebaby-stt-$DEPLOY_ENV' --env-file '$EFFECTIVE_GCP_STT_ENV_FILE' -f '$GCP_STT_COMPOSE_FILE' logs stt-api stt-agent-manager --tail=100"
                        '''
                    }
                }
            }
        }

        stage('Deploy to EC2') {
            when {
                expression { env.BACKEND_CHANGED == 'true' }
            }
            steps {
                withCredentials([sshUserPrivateKey(credentialsId: env.EC2_SSH_CREDENTIALS_ID, keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER')]) {
                    sh '''
                        scp -i "$SSH_KEY" -o StrictHostKeyChecking=no "$EFFECTIVE_COMPOSE_FILE" "$SSH_USER@$EC2_HOST:$EFFECTIVE_DEPLOY_DIR/compose.yml"
                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$EC2_HOST" "cd '$EFFECTIVE_DEPLOY_DIR' && BACKEND_IMAGE='$BACKEND_ALIAS_IMAGE' INTEREST_AI_IMAGE='$INTEREST_AI_ALIAS_IMAGE' DIARY_AI_IMAGE='$DIARY_AI_ALIAS_IMAGE' docker compose pull && BACKEND_IMAGE='$BACKEND_ALIAS_IMAGE' INTEREST_AI_IMAGE='$INTEREST_AI_ALIAS_IMAGE' DIARY_AI_IMAGE='$DIARY_AI_ALIAS_IMAGE' docker compose up -d"
                    '''
                }
            }
        }

        stage('Health Check') {
            when {
                expression { env.BACKEND_CHANGED == 'true' }
            }
            steps {
                withCredentials([sshUserPrivateKey(credentialsId: env.EC2_SSH_CREDENTIALS_ID, keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER')]) {
                    script {
                        timeout(time: 5, unit: 'MINUTES') {
                            waitUntil {
                                def status = sh(
                                    script: '''
                                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$EC2_HOST" "curl -fsS '$EFFECTIVE_HEALTH_URL' | grep -q '\\\"status\\\":\\\"UP\\\"'"
                                    ''',
                                    returnStatus: true
                                )

                                if (status == 0) {
                                    echo 'Health check passed'
                                    return true
                                }

                                echo 'Health check failed. retrying...'
                                sleep 10
                                return false
                            }
                        }
                    }
                }
            }
            post {
                unsuccessful {
                    withCredentials([sshUserPrivateKey(credentialsId: env.EC2_SSH_CREDENTIALS_ID, keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER')]) {
                        // 진단 수집 시간 제한
                        timeout(time: 2, unit: 'MINUTES') {
                            sh '''
                                # 백엔드 배포 실패 진단 수집
                                ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$EC2_HOST" "
                                    cd '$EFFECTIVE_DEPLOY_DIR'

                                    echo '=== container status ==='
                                    docker compose --env-file '.env' -f 'compose.yml' ps -a || true

                                    echo '=== container exit state ==='
                                    docker inspect \
                                        $EFFECTIVE_CONTAINER_NAME_PREFIX-backend \
                                        $EFFECTIVE_CONTAINER_NAME_PREFIX-redis \
                                        $EFFECTIVE_CONTAINER_NAME_PREFIX-interest-ai \
                                        $EFFECTIVE_CONTAINER_NAME_PREFIX-diary-ai \
                                        --format 'name={{.Name}} status={{.State.Status}} exitCode={{.State.ExitCode}} oomKilled={{.State.OOMKilled}} restartCount={{.RestartCount}} error={{.State.Error}}' \
                                        || true

                                    echo '=== container resource usage ==='
                                    docker stats --no-stream \
                                        $EFFECTIVE_CONTAINER_NAME_PREFIX-backend \
                                        $EFFECTIVE_CONTAINER_NAME_PREFIX-redis \
                                        $EFFECTIVE_CONTAINER_NAME_PREFIX-interest-ai \
                                        $EFFECTIVE_CONTAINER_NAME_PREFIX-diary-ai \
                                        || true

                                    echo '=== recent container logs ==='
                                    docker compose --env-file '.env' -f 'compose.yml' logs \
                                        --no-color \
                                        --timestamps \
                                        --tail=200 \
                                        backend redis interest-ai diary-ai \
                                        || true
                                "
                            '''
                        }
                    }
                }
            }
        }

        stage('Deploy Frontend to Vercel') {
            when {
                expression { env.FRONTEND_CHANGED == 'true' }
            }
            steps {
                script {
                    withEnv([
                            "VERCEL_WORKDIR=${env.WORKSPACE}/Frontend",
                            "VERCEL_ORG_ID=${params.VERCEL_ORG_ID}",
                            "VERCEL_PROJECT_ID=${env.EFFECTIVE_VERCEL_PROJECT_ID}"
                    ]) {
                        withCredentials([string(credentialsId: env.VERCEL_CREDENTIALS_ID, variable: 'VERCEL_TOKEN')]) {
                            def deployOutput = sh(
                                    script: '''
                                        set -eu
                                        docker run --rm \
                                          --volumes-from jenkins \
                                          -e VERCEL_TOKEN="$VERCEL_TOKEN" \
                                          -e VERCEL_ORG_ID="$VERCEL_ORG_ID" \
                                          -e VERCEL_PROJECT_ID="$VERCEL_PROJECT_ID" \
                                          -w "$VERCEL_WORKDIR" \
                                          node:22-alpine \
                                          sh -c 'npm install --global vercel && vercel pull --yes --environment=production --token="$VERCEL_TOKEN" && vercel deploy --prod --yes --token="$VERCEL_TOKEN"'
                                    ''',
                                    returnStdout: true
                            ).trim()

                            echo deployOutput
                            env.FRONTEND_DEPLOYMENT_URL = deployOutput.readLines().last()
                        }
                    }
                }
            }
        }
    }

    post {
        always {
            script {
                def buildResult = currentBuild.currentResult
                def branch = env.BRANCH_NAME ?: env.GIT_BRANCH ?: 'unknown'
                def commit = env.GIT_COMMIT ? env.GIT_COMMIT.take(8) : ''
                def targets = []
                if (env.BACKEND_CHANGED == 'true') {
                    targets << 'backend + interest-ai + diary-ai'
                }
                if (env.STT_CHANGED == 'true') {
                    targets << 'stt'
                }
                if (env.FRONTEND_CHANGED == 'true') {
                    targets << 'frontend'
                }
                def target = targets ? targets.join(' + ') : 'deployment'

                if (env.BACKEND_CHANGED == 'false' && env.FRONTEND_CHANGED == 'false' && env.STT_CHANGED == 'false') {
                    sendMattermostNotify('NOT_BUILT', [
                            target  : target,
                            branch  : branch,
                            commit  : commit,
                            buildUrl: env.BUILD_URL,
                            details : 'No AI, Backend, Frontend, infra, or Jenkinsfile changes. Deployment skipped.'
                    ])
                } else {
                    def details = env.FRONTEND_DEPLOYMENT_URL ? "Frontend deployment: ${env.FRONTEND_DEPLOYMENT_URL}" : null
                    sendMattermostNotify(buildResult, [
                            target  : target,
                            branch  : branch,
                            commit  : commit,
                            buildUrl: env.BUILD_URL,
                            details : details
                    ])
                }
            }
            sh 'docker logout || true'
        }
    }
}
