locals {
  common_tags = {
    Project   = var.project_name
    Stage     = var.stage
    ManagedBy = "terraform"
  }

  resource_prefix = "${var.project_name}-${var.stage}"
}
