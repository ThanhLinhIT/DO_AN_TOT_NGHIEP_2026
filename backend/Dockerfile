# Image API (.NET 9). Build context: thư mục backend/
#   docker build -t clinic-api backend

FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src
# Restore riêng theo csproj để tận dụng cache layer khi chỉ đổi code
COPY src/Clinic.Api/Clinic.Api.csproj src/Clinic.Api/
RUN dotnet restore src/Clinic.Api/Clinic.Api.csproj
COPY src/Clinic.Api/ src/Clinic.Api/
RUN dotnet publish src/Clinic.Api/Clinic.Api.csproj -c Release -o /app --no-restore /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:9.0
# Giờ địa phương: SystemClock dùng DateTime.Now cho buổi khám 07:30 / 13:30, container mặc định là UTC
ENV TZ=Asia/Ho_Chi_Minh \
    ASPNETCORE_HTTP_PORTS=8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_gcServer=0
WORKDIR /app
COPY --from=build /app .
# Chạy bằng user không phải root (APP_UID có sẵn trong image .NET 8+)
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Clinic.Api.dll"]
