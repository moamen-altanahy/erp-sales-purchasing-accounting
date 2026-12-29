# Build with the Maven wrapper, run on a JRE only.
FROM eclipse-temurin:17-jdk AS build
WORKDIR /app
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN ./mvnw -B -q dependency:go-offline
COPY src/ src/
RUN ./mvnw -B -q package -DskipTests

FROM eclipse-temurin:17-jre
WORKDIR /app
RUN useradd -r -u 1001 reporting
COPY --from=build /app/target/reporting-service-1.0.0.jar app.jar
USER reporting
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
