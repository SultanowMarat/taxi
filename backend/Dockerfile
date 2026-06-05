FROM golang:1.23-alpine AS build
WORKDIR /app
COPY go.mod ./
COPY . .
RUN go mod tidy
RUN go build -o /taxi-backend ./cmd/server

FROM alpine:3.21
WORKDIR /app
RUN mkdir -p /var/log/taxi
COPY --from=build /taxi-backend /app/taxi-backend
EXPOSE 8080
CMD ["/app/taxi-backend"]
