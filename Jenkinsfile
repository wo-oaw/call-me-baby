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
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Preflight') {
            steps {
                sh '''
                    java -version
                    git --version
                    docker version
                '''
            }
        }

        stage('Gradle Test and Build') {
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
            steps {
                withCredentials([sshUserPrivateKey(credentialsId: env.EC2_SSH_CREDENTIALS_ID, keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER')]) {
                    sh '''
                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$SSH_USER@$EC2_HOST" "
                            i=1
                            while [ \"\$i\" -le 30 ]; do
                                if curl -fsS '$HEALTH_URL' | grep -q '\\\"status\\\":\\\"UP\\\"'; then
                                    echo 'Health check passed'
                                    exit 0
                                fi

                                echo \"Health check failed. retry=\$i\"
                                i=\$((i + 1))
                                sleep 10
                            done

                            echo 'Health check failed after retries'
                            docker compose -f '$DEPLOY_DIR/compose.yml' --env-file '$DEPLOY_DIR/.env' ps
                            docker compose -f '$DEPLOY_DIR/compose.yml' --env-file '$DEPLOY_DIR/.env' logs backend --tail=100
                            exit 1
                        "
                    '''
                }
            }
        }
    }

    post {
        always {
            sh 'docker logout || true'
        }
    }
}
