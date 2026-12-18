#!/bin/bash

# MongoDB Migration Script
# This script provides an easy way to run database migrations

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[MIGRATION]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if .env file exists
if [ ! -f .env ]; then
    print_error ".env file not found. Please create one based on ENV_EXAMPLE.md"
    exit 1
fi

# Load environment variables
export $(cat .env | grep -v '^#' | xargs)

# Check if MONGODB_URI is set
if [ -z "$MONGODB_URI" ]; then
    print_error "MONGODB_URI not found in .env file"
    exit 1
fi

# Function to show help
show_help() {
    echo "MongoDB Migration Script"
    echo ""
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  run                    Run all pending migrations"
    echo "  status                 Show migration status"
    echo "  create <name> [desc]   Create a new migration file"
    echo "  rollback <name>        Rollback a specific migration"
    echo "  help                   Show this help message"
    echo ""
    echo "Examples:"
    echo "  $0 run"
    echo "  $0 status"
    echo "  $0 create add_user_preferences \"Add user preferences field\""
    echo "  $0 rollback add_user_preferences"
}

# Function to run migrations
run_migrations() {
    print_status "Running database migrations..."
    npm run migration:run
    print_success "Migration process completed"
}

# Function to show status
show_status() {
    print_status "Checking migration status..."
    npm run migration:status
}

# Function to create migration
create_migration() {
    local name="$1"
    local description="$2"
    
    if [ -z "$name" ]; then
        print_error "Migration name is required"
        echo "Usage: $0 create <migration-name> [description]"
        exit 1
    fi
    
    print_status "Creating migration: $name"
    npm run migration:create "$name" "$description"
    print_success "Migration file created successfully"
}

# Function to rollback migration
rollback_migration() {
    local name="$1"
    
    if [ -z "$name" ]; then
        print_error "Migration name is required"
        echo "Usage: $0 rollback <migration-name>"
        exit 1
    fi
    
    print_warning "Rolling back migration: $name"
    read -p "Are you sure you want to rollback this migration? (y/N): " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        npm run migration:rollback "$name"
        print_success "Migration rolled back successfully"
    else
        print_status "Rollback cancelled"
    fi
}

# Main script logic
case "$1" in
    "run")
        run_migrations
        ;;
    "status")
        show_status
        ;;
    "create")
        create_migration "$2" "$3"
        ;;
    "rollback")
        rollback_migration "$2"
        ;;
    "help"|"--help"|"-h"|"")
        show_help
        ;;
    *)
        print_error "Unknown command: $1"
        echo ""
        show_help
        exit 1
        ;;
esac
