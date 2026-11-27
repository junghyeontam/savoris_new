# Production image for the SAVORIS backend (used by Render/Fly/any Docker host).
# Build context: savoris_be/
FROM eclipse-temurin:17-jdk AS build
WORKDIR /app
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN sed -i 's/\r$//' mvnw && chmod +x mvnw && ./mvnw -B -q dependency:go-offline
COPY src src
RUN ./mvnw -B -q -Dmaven.test.skip=true package

FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/target/Savoris-0.0.1-SNAPSHOT.jar app.jar
ENV JAVA_TOOL_OPTIONS="-Duser.timezone=Asia/Ho_Chi_Minh -XX:MaxRAMPercentage=75"
EXPOSE 8080
# PORT is provided by the host; secrets (DB_*, JWT_*_KEY_PATH, CORS_ALLOWED_ORIGINS) come from environment variables.
CMD ["java", "-jar", "app.jar"]
