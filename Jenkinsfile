def sendMattermostNotify(String result, Map info = [:]) {
    def titleLine = result == 'SUCCESS'
            ? '## Jenkins backend deployment success'
            : result == 'NOT_BUILT'
                    ? '## Jenkins backend deployment skipped'
                    : '## Jenkins backend deployment failed'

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

pipeline {
    agent any

    parameters {
        string(name: 'DOCKER_IMAGE', defaultValue: 'wooaw/callmebaby-backend', description: 'Docker Hub image name without tag')
        string(name: 'EC2_HOST', defaultValue: 'i15B101.p.ssafy.io', description: 'EC2 host or domain')
        string(name: 'DEPLOY_DIR', defaultValue: '/opt/callmebaby/backend', description: 'Deployment directory on EC2')
        string(name: 'HEALTH_URL', defaultValue: 'http://localhost:8080/actuator/health', description: 'Health check URL from EC2')
    }

    environment {
        DOCKERHUB_CREDENTIALS_ID = 'dockerhub-credentials'
        EC2_SSH_CREDENTIALS_ID = 'ec2-ssh-key'
        BACKEND_CHANGED = 'true'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Check Backend Changes') {
            steps {
                script {
                    def changedFiles = sh(
                            script: '''
                                if [ -n "$GIT_PREVIOUS_SUCCESSFUL_COMMIT" ] && git cat-file -e "$GIT_PREVIOUS_SUCCESSFUL_COMMIT^{commit}" 2>/dev/null; then
                                    git diff --name-only "$GIT_PREVIOUS_SUCCESSFUL_COMMIT" "$GIT_COMMIT"
                                elif [ -n "$GIT_PREVIOUS_COMMIT" ] && git cat-file -e "$GIT_PREVIOUS_COMMIT^{commit}" 2>/dev/null; then
                                    git diff --name-only "$GIT_PREVIOUS_COMMIT" "$GIT_COMMIT"
                                else
                                    git diff-tree --no-commit-id --name-only -r -m "$GIT_COMMIT"
                                fi
                            ''',
                            returnStdout: true
                    ).trim()

                    if (!changedFiles) {
                        echo 'No change list was available. Continuing backend deployment.'
                        env.BACKEND_CHANGED = 'true'
                        return
                    }

                    def backendChanged = changedFiles.readLines().any { file ->
                        file == 'Jenkinsfile'
                                || file.startsWith('AI/')
                                || file.startsWith('Backend/')
                                || file.startsWith('infra/')
                    }

                    env.BACKEND_CHANGED = backendChanged ? 'true' : 'false'

                    if (backendChanged) {
                        echo "Backend-related changes detected:\n${changedFiles}"
                    } else {
                        currentBuild.result = 'NOT_BUILT'
                        echo "No backend-related changes detected. Skipping backend deployment.\n${changedFiles}"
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
                    sh '''
                        chmod +x gradlew
                        ./gradlew test bootJar --no-daemon
                    '''
                }
            }
        }

        stage('Docker Build') {
            when {
                expression { env.BACKEND_CHANGED == 'true' }
            }
            steps {
                script {
                    env.IMAGE_TAG = "${params.DOCKER_IMAGE}:${env.BUILD_NUMBER}"
                    env.LATEST_TAG = "${params.DOCKER_IMAGE}:latest"
                }
                sh '''
                    docker build -t "$IMAGE_TAG" -t "$LATEST_TAG" Backend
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
                        docker push "$LATEST_TAG"
                    '''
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
                        scp -i "$SSH_KEY" -o StrictHostKeyChecking=no infra/backend/compose.yml "$SSH_USER@$EC2_HOST:$DEPLOY_DIR/compose.yml"
                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$EC2_HOST" "cd '$DEPLOY_DIR' && docker compose pull && docker compose up -d"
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
                                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$EC2_HOST" "curl -fsS '$HEALTH_URL' | grep -q '\\\"status\\\":\\\"UP\\\"'"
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
                failure {
                    withCredentials([sshUserPrivateKey(credentialsId: env.EC2_SSH_CREDENTIALS_ID, keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER')]) {
                        sh '''
                            ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$EC2_HOST" "docker compose -f '$DEPLOY_DIR/compose.yml' --env-file '$DEPLOY_DIR/.env' ps && docker compose -f '$DEPLOY_DIR/compose.yml' --env-file '$DEPLOY_DIR/.env' logs backend --tail=100"
                        '''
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

                if (env.BACKEND_CHANGED == 'false') {
                    sendMattermostNotify('NOT_BUILT', [
                            branch  : branch,
                            commit  : commit,
                            buildUrl: env.BUILD_URL,
                            details : 'No AI, Backend, infra, or Jenkinsfile changes. Deployment skipped.'
                    ])
                } else {
                    sendMattermostNotify(buildResult, [
                            branch  : branch,
                            commit  : commit,
                            buildUrl: env.BUILD_URL
                    ])
                }
            }
            sh 'docker logout || true'
        }
    }
}
