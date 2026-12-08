# syntax=docker/dockerfile:1.7
# ---------- Build stage ----------
FROM maven:3.10.0-eclipse-temurin-27 AS build
WORKDIR /build

# Resolve dependencies first so this layer is cached until pom.xml changes
COPY pom.xml .
RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline

COPY src ./src
# Tests run in CI before the image is built (.github/workflows/backend.yml)
RUN --mount=type=cache,target=/root/.m2 mvn -B -q package -DskipTests \
    && cp target/online-banking-system-*.jar /build/app.jar \
    # layered jar -> smaller, cacheable image layers
    && java -Djarmode=tools -jar /build/app.jar extract --layers --launcher --destination /build/extracted

# ---------- Runtime stage ----------
FROM eclipse-temurin:25-jre-noble

# Run as an unprivileged user (UID matches the Kubernetes securityContext)
RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --no-create-home app

WORKDIR /app
COPY --from=build --chown=app:app /build/extracted/dependencies/ ./
COPY --from=build --chown=app:app /build/extracted/spring-boot-loader/ ./
COPY --from=build --chown=app:app /build/extracted/snapshot-dependencies/ ./
COPY --from=build --chown=app:app /build/extracted/application/ ./

USER 10001
# 8080 = API (routed by the ingress), 8081 = actuator (probes + metrics, internal only)
EXPOSE 8080 8081

# Size the heap from the container memory limit; /tmp is an emptyDir (read-only root fs)
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75.0 -XX:+ExitOnOutOfMemoryError -Djava.io.tmpdir=/tmp"

ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
