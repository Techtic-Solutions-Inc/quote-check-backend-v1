# QuoteCheckIt.com Platform Backend

A NestJS-based backend application for an QuoteCheckIt.com platform that implements a comprehensive authentication and authorization system with role-based access control.

## 🏗️ Project Overview

This is a NestJS-based backend application that provides a robust foundation for an QuoteCheckIt.com platform with comprehensive authentication and authorization capabilities. The project follows a modular architecture with clear separation of concerns and implements JWT-based authentication with role-based access control.

## 🏛️ Project Architecture

### Core Structure

```
src/
├── main.ts                 # Application entry point
├── app.module.ts          # Root module configuration
├── common/                # Shared utilities and components
│   ├── guards/           # Authentication & authorization guards
│   ├── decorators/       # Custom decorators
│   ├── strategies/       # Passport strategies
│   ├── utils/            # Utility functions
│   ├── services/         # Shared services
│   ├── constants/        # Application constants
│   └── types/            # TypeScript type definitions
├── modules/              # Feature modules (to be implemented)
├── database/             # Database configuration & schemas
│   └── schemas/          # Database schemas
└── configs/              # Configuration files
```

## 🔐 Authentication & Authorization Implementation

### 1. Role-Based Access Control (RBAC)

### 2. JWT Authentication Strategy

- **JWT Strategy**: Comprehensive validation including token type, role consistency, and status
- **JWT Guard**: Simple wrapper around Passport's JWT strategy
- **Token Management**: Access tokens (15m) and refresh tokens (30d)

### 3. Database Architecture

- **Single Database Design**: Stores users, roles and all data in one database
- **User Schema**: Complete user model with role-based fields and authentication data

## 🚀 Getting Started

### Prerequisites

- Node.js (v16 or higher)
- MongoDB
- Yarn package manager

### Installation

1. **Clone the repository**

```bash
git clone <repository-url>
cd quote-check-backend
```

2. **Install dependencies**

```bash
yarn install
```

3. **Environment Setup**

```bash
cp env.example .env
# Edit .env with your configuration
```

4. **Start MongoDB**

```bash
# Make sure MongoDB is running on localhost:27017
```

5. **Run the application**

```bash
# Development mode
yarn start:dev

# Production build
yarn build
yarn start:prod
```

### Environment Variables

Create a `.env` file based on `env.example`:

```env
# Application Configuration
PORT=3000
NODE_ENV=development

# JWT Configuration
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=30d

# Database Configuration
MONGODB_URI=mongodb://localhost:27017/quote-check

# CORS Configuration
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3001
```

## 📚 API Documentation

Once the application is running, you can access the Swagger documentation at:

- **Swagger UI**: http://localhost:3000/api

## 🔧 Available Scripts

```bash
# Development
yarn start:dev          # Start in development mode with hot reload
yarn start:debug        # Start in debug mode

# Production
yarn build              # Build the application
yarn start:prod         # Start in production mode

# Testing
yarn test               # Run tests
yarn test:watch         # Run tests in watch mode
yarn test:cov           # Run tests with coverage

# Code Quality
yarn lint               # Run ESLint
yarn format             # Format code with Prettier
```

## 🎯 Key Features

### Security Features

- ✅ JWT-based authentication with access/refresh token pattern
- ✅ Role-based authorization with granular permissions
- ✅ Password hashing with bcrypt
- ✅ Token expiration and refresh mechanisms
- ✅ CORS configuration

### Developer Experience

- ✅ TypeScript with strict typing
- ✅ Swagger/OpenAPI documentation
- ✅ Comprehensive logging for debugging
- ✅ Modular architecture for scalability
- ✅ Comprehensive error handling

### Core Components Implemented

#### Authentication Infrastructure

- JWT Strategy with comprehensive validation
- Role-based access control guards
- Custom decorators for role and user extraction
- Token utility functions for generation and management

#### Database Schema

- User schema with role-based fields
- Proper indexing for performance
- Soft delete support
- Timestamp tracking

#### Utilities

- Token generation and validation utilities
- JWT utility functions
- Type definitions for JWT payloads

## 🔒 Role-Based Access Control

## 🗄️ Database Schema

### User Schema

```typescript
{
  email: string;           // Unique, lowercase
  password: string;         // Hashed with bcrypt
  firstName: string;
  lastName: string;
  role: RoleEnum;
  isActive: boolean;        // Account status
  isEmailVerified: boolean;
  lastLoginAt?: Date;
  deletedAt?: Date;         // Soft delete support
}
```

## 📦 Dependencies

### Core Dependencies

- `@nestjs/core` - NestJS core framework
- `@nestjs/common` - Common NestJS utilities
- `@nestjs/platform-express` - Express platform
- `@nestjs/config` - Configuration management
- `@nestjs/jwt` - JWT module
- `@nestjs/passport` - Passport integration
- `@nestjs/mongoose` - MongoDB integration
- `@nestjs/swagger` - API documentation

### Authentication & Security

- `passport` - Authentication middleware
- `passport-jwt` - JWT strategy for Passport
- `passport-local` - Local strategy for Passport
- `bcryptjs` - Password hashing
- `mongoose` - MongoDB ODM

### Development Dependencies

- `typescript` - TypeScript compiler
- `@nestjs/cli` - NestJS CLI
- `eslint` - Code linting
- `prettier` - Code formatting
- `nodemon` - Development server

## 🚧 Current Status

### ✅ Completed

- Project structure and configuration
- Authentication infrastructure (JWT strategy, guards, decorators)
- Database schema for users
- Utility functions for token management
- Role-based access control system
- Swagger documentation setup
- Environment configuration

### 🔄 Next Steps

- Implement authentication module (login, register, refresh)
- Implement user management module
- Add comprehensive error handling
- Add validation pipes and DTOs
- Add testing suite
- Add logging and monitoring

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Run linting and tests
6. Submit a pull request

## 📄 License

This project is licensed under the ISC License.

## 🆘 Support

For support and questions, please open an issue in the repository.
