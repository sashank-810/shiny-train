terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
    }
  }
}

provider "aws" {
  region  = var.aws_region
  profile = var.aws_profile
}

#####################
# ECR REPOSITORY
#####################

resource "aws_ecr_repository" "backend" {
  name                 = "stormcrafters-backend"
  image_tag_mutability = "MUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }
}

#####################
# IAM ROLE FOR APP RUNNER TO READ ECR
#####################

resource "aws_iam_role" "apprunner_ecr_access_role" {
  name = "stormcrafters-apprunner-ecr-access-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "build.apprunner.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "apprunner_ecr_access_attach" {
  role       = aws_iam_role.apprunner_ecr_access_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSAppRunnerServicePolicyForECRAccess"
}

#####################
# APP RUNNER SERVICE
#####################

resource "aws_apprunner_service" "backend" {
  service_name = "stormcrafters-backend"

  source_configuration {
    authentication_configuration {
      access_role_arn = aws_iam_role.apprunner_ecr_access_role.arn
    }

    image_repository {
      image_repository_type = "ECR"
      image_identifier      = "${aws_ecr_repository.backend.repository_url}:latest"

      image_configuration {
        port = "5001"

        runtime_environment_variables = {
          NODE_ENV                       = "production"
          PORT                           = "5001"
          JWT_SECRET                     = var.jwt_secret
          EMAIL_USER                     = var.email_user
          EMAIL_PASS                     = var.email_pass
          FIREBASE_PROJECT_ID            = var.firebase_project_id
          GOOGLE_APPLICATION_CREDENTIALS = "/app/midterm-transvahan-firebase-adminsdk-fbsvc-f78f96cb89.json"
          GOOGLE_CLOUD_ENABLE_O11Y_TELEMETRY = "0"
          GOOGLE_MAPS_API_KEY            = var.google_maps_api_key
          ADMIN_PORTAL_ORIGIN            = var.admin_portal_origin
          MOBILE_APP_ORIGIN              = var.mobile_app_origin
        }
      }
    }

    auto_deployments_enabled = true
  }

  instance_configuration {
    cpu    = "1024"
    memory = "2048"
  }

  tags = {
    Project = "StormCrafters"
    Env     = var.environment
  }
}

#####################
# S3 BUCKET FOR ADMIN PORTAL
#####################

resource "aws_s3_bucket" "admin_portal" {
  bucket = "stormcrafters-admin-portal"  # Change this to your preferred name

  tags = {
    "Project" = "StormCrafters"
    "Env"     = var.environment
  }
}

resource "aws_s3_bucket_website_configuration" "admin_portal" {
  bucket = aws_s3_bucket.admin_portal.bucket

  index_document {
    suffix = "index.html"
  }

  error_document {
    key = "error.html"  # Optional for custom error pages
  }
}

#####################
# CLOUDFRONT ORIGIN ACCESS IDENTITY
#####################

resource "aws_cloudfront_origin_access_identity" "admin_portal_oai" {
  comment = "OAI for StormCrafters Admin Portal"
}
#####################
# CLOUDFRONT DISTRIBUTION FOR ADMIN PORTAL (S3 REST ORIGIN)
#####################

resource "aws_cloudfront_distribution" "admin_portal" {
  origin {
    # Use the working S3 REST endpoint
    domain_name = aws_s3_bucket.admin_portal.bucket_regional_domain_name
    origin_id   = "s3-origin-admin-portal"

    # Public bucket, no OAI – empty string is allowed here
    s3_origin_config {
      origin_access_identity = ""
    }
  }

  enabled             = true
  is_ipv6_enabled     = true
  comment             = "Admin Portal for StormCrafters"
  default_root_object = "index.html"

  default_cache_behavior {
    target_origin_id       = "s3-origin-admin-portal"
    viewer_protocol_policy = "redirect-to-https"

    allowed_methods = ["GET", "HEAD"]
    cached_methods  = ["GET", "HEAD"]

    forwarded_values {
      query_string = false

      cookies {
        forward = "none"
      }
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }

  tags = {
    Project = "StormCrafters"
    Env     = var.environment
  }
}

output "admin_portal_url" {
  value = aws_cloudfront_distribution.admin_portal.domain_name
}
