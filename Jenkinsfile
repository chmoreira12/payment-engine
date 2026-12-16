pipeline {
    agent { label 'payment-engine-linux' }

    options {
        skipDefaultCheckout()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '10', artifactNumToKeepStr: '5'))
        timeout(time: 45, unit: 'MINUTES')
    }

    parameters {
        booleanParam(name: 'RUN_SONAR', defaultValue: true, description: 'Require local SonarQube quality gates. Disable only for verification without analysis.')
    }

    environment {
        CI = 'true'
    }

    stages {
        stage('Checkout') {
            steps {
                deleteDir()
                checkout scm
            }
        }

        stage('Toolchain') {
            steps {
                sh 'bash infrastructure/jenkins/check-agent.sh'
            }
        }

        stage('Payment Service') {
            steps {
                sh 'mvn -B -ntp -f services/payment-service/pom.xml clean verify'
                sh 'test -s services/payment-service/target/site/jacoco/jacoco.xml'
                sh 'test -n "$(find services/payment-service/target/surefire-reports -name "TEST-*.xml" -print -quit)"'
            }
            post {
                always {
                    junit testResults: 'services/payment-service/target/surefire-reports/TEST-*.xml', allowEmptyResults: true
                }
                success {
                    archiveArtifacts artifacts: 'services/payment-service/target/payment-service-0.1.0-SNAPSHOT.jar,services/payment-service/target/site/jacoco/**', fingerprint: true
                }
            }
        }

        stage('Transaction Processor') {
            steps {
                sh 'mvn -B -ntp -f services/transaction-processor/pom.xml clean verify'
                sh 'test -s services/transaction-processor/target/site/jacoco/jacoco.xml'
                sh 'test -n "$(find services/transaction-processor/target/surefire-reports -name "TEST-*.xml" -print -quit)"'
            }
            post {
                always {
                    junit testResults: 'services/transaction-processor/target/surefire-reports/TEST-*.xml', allowEmptyResults: true
                }
                success {
                    archiveArtifacts artifacts: 'services/transaction-processor/target/transaction-processor-0.1.0-SNAPSHOT.jar,services/transaction-processor/target/site/jacoco/**', fingerprint: true
                }
            }
        }

        stage('Operations Console') {
            steps {
                dir('frontend') {
                    sh 'npm ci --no-audit --no-fund'
                    sh 'npm run build'
                    sh 'npm run test:ci'
                    sh 'test -s test-results/junit.xml'
                    sh 'test -s dist/payment-engine-console/browser/index.html'
                }
            }
            post {
                always {
                    junit testResults: 'frontend/test-results/junit.xml', allowEmptyResults: true
                }
                success {
                    archiveArtifacts artifacts: 'frontend/dist/payment-engine-console/browser/**', fingerprint: true
                }
            }
        }

        stage('Payment Service Quality Gate') {
            when { expression { return params.RUN_SONAR } }
            steps {
                withCredentials([string(credentialsId: 'sonar-payment-service-token', variable: 'SONAR_TOKEN')]) {
                    sh 'bash infrastructure/sonarqube/scan-service.sh payment-service'
                }
            }
        }

        stage('Transaction Processor Quality Gate') {
            when { expression { return params.RUN_SONAR } }
            steps {
                withCredentials([string(credentialsId: 'sonar-transaction-processor-token', variable: 'SONAR_TOKEN')]) {
                    sh 'bash infrastructure/sonarqube/scan-service.sh transaction-processor'
                }
            }
        }
    }

    post {
        success {
            script {
                if (params.RUN_SONAR) {
                    echo 'Verification and both SonarQube quality gates passed.'
                } else {
                    echo 'Verification passed without SonarQube analysis (explicitly disabled).'
                }
            }
            echo 'No deployment or publication was performed.'
        }
        unsuccessful {
            echo 'Verification did not pass. Inspect stage logs and available test reports.'
        }
    }
}
