output "backend_ecr_repository_url" {
  value       = aws_ecr_repository.backend.repository_url
  description = "ECR URL for backend image"
}

output "backend_service_url" {
  value       = aws_apprunner_service.backend.service_url
  description = "Public URL of the backend service"
}
