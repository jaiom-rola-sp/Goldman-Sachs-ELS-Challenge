import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ThemeService } from '../services/theme.service';

@Component({
  selector: 'app-theme-toggle',
  standalone: true,
  imports: [CommonModule],
  template: `
    <button
      (click)="toggleTheme()"
      class="fixed bottom-6 right-6 p-3 rounded-full transition-all duration-300 shadow-lg hover:shadow-xl hover:scale-110 z-50
             bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600
             hover:bg-gray-50 dark:hover:bg-gray-700"
      [attr.aria-label]="themeService.isDarkMode() ? 'Switch to light mode' : 'Switch to dark mode'"
      title="{{ themeService.isDarkMode() ? 'Switch to light mode' : 'Switch to dark mode' }}">

      <!-- Sun Icon (Light Mode) -->
      <svg
        *ngIf="!themeService.isDarkMode()"
        class="w-6 h-6 text-yellow-500 transition-all duration-300"
        fill="currentColor"
        viewBox="0 0 24 24">
        <path d="M12 3V1m0 22v-2m9-9h2M1 12h2m15.364-6.364l1.414-1.414M4.222 19.778l1.414-1.414m12.728 0l1.414 1.414M4.222 4.222l1.414 1.414M16 12a4 4 0 11-8 0 4 4 0 018 0z"/>
      </svg>

      <!-- Moon Icon (Dark Mode) -->
      <svg
        *ngIf="themeService.isDarkMode()"
        class="w-6 h-6 text-blue-300 transition-all duration-300"
        fill="currentColor"
        viewBox="0 0 24 24">
        <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>
      </svg>
    </button>
  `
})
export class ThemeToggleComponent {
  themeService = inject(ThemeService);

  toggleTheme(): void {
    this.themeService.toggleTheme();
  }
}